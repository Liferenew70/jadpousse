/* =========================================================
   GitPlay — play.js
   Moteur complet : VFS, Terminal, Git, UI, Tutoriel
   ========================================================= */
(function () {
    'use strict';

    /* ---------------------------------------------------------
       1. ÉTAT GLOBAL (VFS + GIT + UI)
       --------------------------------------------------------- */
    const state = {
        user: '',
        repo: '',
        vfs: {}, // { 'index.html': { content: '', tracked: false, staged: false } }
        git: {
            initialized: false,
            branch: 'main',
            branches: [{ name: 'main', color: '#4ec9b0' }],
            commits: [],
            remoteCommits: [],
            headIdx: -1,
            remotes: {},
            stash: []
        },
        ui: {
            activeFile: null,
            openTabs: [],
            activePanel: 'explorer'
        },
        tutorial: { active: false, step: 0 },
        history: [],
        histIdx: -1
    };

    function genHash() { return Math.random().toString(16).substr(2, 7); }
    function now() { const d = new Date(); return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`; }
    function getBranchColor(name) { return name === 'main' ? '#4ec9b0' : name === 'junior' ? '#dcdcaa' : '#569cd6'; }

    /* ---------------------------------------------------------
       2. DOM ELEMENTS
       --------------------------------------------------------- */
    const $ = s => document.querySelector(s);
    const $$ = s => document.querySelectorAll(s);

    const inpUser = $('#inp-user'), inpRepo = $('#inp-repo'), btnStart = $('#btn-start'), onbError = $('#onb-error');
    const overlay = $('#onboarding-overlay'), app = $('#app'), statusBar = $('#status-bar');
    const ghUser = $('#gh-user'), ghRepo = $('#gh-repo');
    const sbBranch = $('#sb-branch');
    const chkGuide = $('#chk-guide'), guidePanel = $('#guide-panel'), guideBody = $('#guide-body'), btnCloseGuide = $('#btn-close-guide');
    
    const sidebar = $('#sidebar');
    const fileTree = $('#file-tree'), changesList = $('#changes-list');
    const editorTabs = $('#editor-tabs'), editorContainer = $('#editor-container'), editorWelcome = $('#editor-welcome');
    const graphContainer = $('#graph-container'), canvas = $('#git-graph-canvas'), ctxG = canvas.getContext('2d');
    
    const termHistory = $('#term-history'), termInput = $('#term-input'), termPrompt = $('#term-prompt'), termSuggest = $('#term-suggest');
    const btnClear = $('#btn-clear');

    const ghEditBtn = $('#gh-edit-btn');
    const ghFilesList = $('#gh-files-list'), ghCommitsList = $('#gh-commits-list'), ghBranchesList = $('#gh-branches-list');
    const ghCountC = $('#gh-count-c'), ghCountB = $('#gh-count-b');

    /* ---------------------------------------------------------
       3. ONBOARDING & INIT
       --------------------------------------------------------- */
    function checkOnb() { btnStart.disabled = !(inpUser.value.trim() && inpRepo.value.trim()); }
    inpUser.addEventListener('input', checkOnb);
    inpRepo.addEventListener('input', checkOnb);

    btnStart.addEventListener('click', () => {
        state.user = inpUser.value.trim().replace(/\s+/g, '-');
        state.repo = inpRepo.value.trim().replace(/\s+/g, '-');
        if (!/^[a-zA-Z0-9_-]+$/.test(state.user) || !/^[a-zA-Z0-9_.-]+$/.test(state.repo)) {
            onbError.textContent = 'Caractères invalides.'; return;
        }
        overlay.style.display = 'none';
        app.classList.remove('hidden');
        statusBar.classList.remove('hidden');
        ghUser.textContent = state.user; ghRepo.textContent = state.repo;
        
        // Init VFS
        state.vfs = {
            'index.html': { content: '<h1>Mon Super Site</h1>\n', tracked: false, staged: false },
            'style.css': { content: 'body {\n  background: #fff;\n  color: #333;\n}\n', tracked: false, staged: false }
        };
        
        updatePrompt();
        renderExplorer();
        renderGithub();
        termInput.disabled = false;
        termInput.focus();
        addLine(`Workspace "${state.repo}" ouvert.`, 'sys');
        addLine('Tape "help" pour les commandes.', 'info');
    });

    /* ---------------------------------------------------------
       4. UI RENDERING
       --------------------------------------------------------- */
    function updatePrompt() {
        termPrompt.textContent = `${state.user}@${state.git.branch}:~/${state.repo}$ `;
    }

    // --- Explorateur & Modifications (U, A, M) ---
    function renderExplorer() {
        let treeHtml = '';
        let changesHtml = '';
        for (const [name, file] of Object.entries(state.vfs)) {
            const isActive = state.ui.activeFile === name ? 'active' : '';
            const icon = name.endsWith('.html') ? '🌐' : name.endsWith('.css') ? '🎨' : name.endsWith('.js') ? '⚡' : '📄';
            treeHtml += `<div class="file-item ${isActive}" data-file="${name}"><span class="file-icon">${icon}</span>${name}</div>`;
            
            if (!file.tracked && !file.staged) {
                changesHtml += `<div class="change-item"><span class="file-status u">U</span>${name}</div>`;
            } else if (file.staged) {
                changesHtml += `<div class="change-item"><span class="file-status a">A</span>${name}</div>`;
            } else if (file.tracked && file.content !== state.getLastCommittedContent(name)) {
                changesHtml += `<div class="change-item"><span class="file-status m">M</span>${name}</div>`;
            }
        }
        fileTree.innerHTML = treeHtml;
        changesList.innerHTML = changesHtml || '<div style="padding:8px 16px;font-size:0.8rem;color:#858585">Aucune modification</div>';

        // Attach click events
        fileTree.querySelectorAll('.file-item').forEach(el => {
            el.addEventListener('click', () => openFile(el.dataset.file));
        });
    }

    // Helper pour sauvegarder le contenu lors du commit
    state.getLastCommittedContent = function(name) {
        if (!this.git.initialized) return state.vfs[name]?.content || '';
        // On remonte l'historique pour trouver le dernier contenu commité pour ce fichier
        for (let i = this.git.commits.length - 1; i >= 0; i--) {
            if (this.git.commits[i].files[name] !== undefined) return this.git.commits[i].files[name];
        }
        return '';
    };

    // --- Éditeur ---
    function openFile(name) {
        if (!state.ui.openTabs.includes(name)) state.ui.openTabs.push(name);
        state.ui.activeFile = name;
        renderTabs();
        renderEditor();
        renderExplorer();
        closeMobileSidebar();
    }

    function renderTabs() {
        editorTabs.innerHTML = state.ui.openTabs.map(name => {
            const isActive = name === state.ui.activeFile ? 'active' : '';
            return `<div class="editor-tab ${isActive}" data-file="${name}">${name}<span class="close-tab" data-close="${name}">✕</span></div>`;
        }).join('');
        
        editorTabs.querySelectorAll('.editor-tab').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target.dataset.close) {
                    closeTab(e.target.dataset.close);
                } else {
                    openFile(el.dataset.file);
                }
            });
        });
    }

    function closeTab(name) {
        state.ui.openTabs = state.ui.openTabs.filter(t => t !== name);
        if (state.ui.activeFile === name) {
            state.ui.activeFile = state.ui.openTabs[0] || null;
        }
        renderTabs(); renderEditor(); renderExplorer();
    }

    function renderEditor() {
        editorContainer.querySelectorAll('.code-textarea').forEach(el => el.remove());
        editorWelcome.style.display = state.ui.activeFile ? 'none' : 'flex';
        
        if (state.ui.activeFile && state.vfs[state.ui.activeFile]) {
            const textarea = document.createElement('textarea');
            textarea.className = 'code-textarea';
            textarea.value = state.vfs[state.ui.activeFile].content;
            textarea.spellcheck = false;
            
            textarea.addEventListener('input', (e) => {
                state.vfs[state.ui.activeFile].content = e.target.value;
                // Si le fichier est suivi mais pas stagé, il devient Modified
                const file = state.vfs[state.ui.activeFile];
                if (file.tracked && !file.staged) {
                    renderExplorer(); // Met à jour le statut M
                }
                // Si on est à l'étape du tuto "edit", avancer
                if (state.tutorial.active && state.tutorial.step === 4 && state.ui.activeFile === 'index.html' && e.target.value.includes('<p>')) {
                    advanceTutorial();
                }
                if (state.tutorial.active && state.tutorial.step === 10 && state.ui.activeFile === 'index.html' && e.target.value.includes('<p>deuxième')) {
                    advanceTutorial();
                }
                if (state.tutorial.active && state.tutorial.step === 14 && state.ui.activeFile === 'index.html' && e.target.value.includes('<a>')) {
                    advanceTutorial();
                }
            });
            editorContainer.appendChild(textarea);
        }
    }

    // --- Graph Canvas ---
    let resizeObserver = new ResizeObserver(() => drawGraph());
    
    function drawGraph() {
        if (!graphContainer.offsetParent) return; // Si caché
        const dpr = window.devicePixelRatio || 1;
        const rect = graphContainer.getBoundingClientRect();
        canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
        canvas.style.width = rect.width + 'px'; canvas.style.height = rect.height + 'px';
        ctxG.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctxG.clearRect(0, 0, rect.width, rect.height);
        
        const commits = state.git.commits;
        if (!commits.length) {
            ctxG.fillStyle = '#858585'; ctxG.font = '12px "JetBrains Mono"'; ctxG.textAlign = 'center';
            ctxG.fillText('Aucun commit', rect.width/2, rect.height/2); return;
        }

        const cols = {}; let cIdx = 0;
        [...new Set(commits.map(c => c.branch))].forEach(b => { cols[b] = cIdx++; });
        const colW = Math.min(60, (rect.width - 40) / Math.max(1, cIdx));
        const rowH = 40, startX = 30, startY = 20;

        commits.forEach((c, i) => {
            const x = startX + (cols[c.branch] || 0) * colW;
            const y = startY + i * rowH;
            const color = getBranchColor(c.branch);

            c.parents.forEach(pHash => {
                const pI = commits.findIndex(pc => pc.hash === pHash);
                if (pI > -1) {
                    const p = commits[pI]; const px = startX + (cols[p.branch] || 0) * colW; const py = startY + pI * rowH;
                    ctxG.beginPath(); ctxG.moveTo(px, py);
                    if (px === x) { ctxG.lineTo(x, y); } else { ctxG.bezierCurveTo(px, py+15, x, y-15, x, y); }
                    ctxG.strokeStyle = '#3e3e3e'; ctxG.lineWidth = 2; ctxG.stroke();
                }
            });
            ctxG.beginPath(); ctxG.arc(x, y, c.isMerge ? 7 : 5, 0, Math.PI * 2);
            ctxG.fillStyle = color; ctxG.fill();
            if (c.isMerge) { ctxG.strokeStyle = '#1e1e1e'; ctxG.lineWidth = 2; ctxG.stroke(); }

            ctxG.fillStyle = '#858585'; ctxG.font = '9px "JetBrains Mono"'; ctxG.textAlign = 'left';
            ctxG.fillText(c.hash, x + 12, y + 3);
            ctxG.fillStyle = '#cccccc'; ctxG.font = '10px "Space Grotesk"';
            ctxG.fillText(c.msg.substring(0, 20) + (c.msg.length>20?'...':''), x + 70, y + 3);
            if (i === state.git.headIdx) {
                ctxG.fillStyle = color; ctxG.font = 'bold 9px "JetBrains Mono"'; ctxG.fillText('HEAD', x + 12, y - 10);
            }
        });
    }

    // --- GitHub UI ---
    function renderGithub() {
        const remotes = state.git.remoteCommits;
        // Fichiers
        let fHtml = '';
        for (const name in state.vfs) {
            const icon = name.endsWith('.html') ? '📄' : '🎨';
            fHtml += `<div class="gh-file-row">${icon} ${name}</div>`;
        }
        ghFilesList.innerHTML = fHtml;

        // Commits
        ghCountC.textContent = remotes.length;
        ghCommitsList.innerHTML = remotes.length ? remotes.slice().reverse().map(c => 
            `<div class="gh-commit-row"><span class="gh-commit-hash">${c.hash}</span> ${c.msg} <span style="float:right;color:#858585">${c.time}</span></div>`
        ).join('') : '<div style="padding:10px;color:#858585;font-size:0.8rem;text-align:center">Aucun commit</div>';

        // Branches
        const pushedBranches = state.git.branches.filter(b => b.track);
        ghCountB.textContent = pushedBranches.length;
        ghBranchesList.innerHTML = pushedBranches.map(b => 
            `<div class="gh-branch-row">${b.name} ${b.name==='main'?'<span style="color:#4ec9b0;font-size:0.7rem">DEFAULT</span>':''}</div>`
        ).join('');
    }

    // --- Sidebar Mobile ---
    function closeMobileSidebar() { if(window.innerWidth <= 768) sidebar.classList.remove('mobile-open'); }
    $$('.ab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            $$('.ab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            $$('.sidebar-content').forEach(p => p.classList.remove('active'));
            const panelId = btn.dataset.panel;
            $(`#panel-${panelId}`).classList.add('active');
            if(window.innerWidth <= 768) sidebar.classList.add('mobile-open');
            if (panelId === 'git-graph') setTimeout(drawGraph, 50);
        });
    });
    $$('.gh-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            $$('.gh-tab').forEach(t => t.classList.remove('active'));
            $$('.gh-tab-pane').forEach(p => p.classList.remove('active'));
            tab.classList.add('active');
            $(`#pane-${tab.dataset.tab}`).classList.add('active');
        });
    });

    /* ---------------------------------------------------------
       5. TERMINAL LOGIC
       --------------------------------------------------------- */
    function addLine(text, cls) {
        const d = document.createElement('div');
        d.className = 't-line ' + (cls || '');
        d.innerHTML = text; termHistory.appendChild(d);
        termHistory.scrollTop = termHistory.scrollHeight;
    }

    termInput.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && termSuggest.textContent) { e.preventDefault(); termInput.value += termSuggest.textContent; termSuggest.textContent = ''; }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (state.histIdx < state.history.length - 1) { state.histIdx++; termInput.value = state.history[state.history.length - 1 - state.histIdx]; termInput.dispatchEvent(new Event('input')); }
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            const val = termInput.value.trim(); termInput.value = ''; termSuggest.textContent = '';
            if (val) { state.history.push(val); state.histIdx = -1; processCmd(val); }
        }
    });

    termInput.addEventListener('input', () => {
        const v = termInput.value; termSuggest.textContent = '';
        if (!v || !v.startsWith('git')) return;
        for (let i = 0; i < GIT_CMDS.length; i++) {
            if (GIT_CMDS[i].s.startsWith(v) && GIT_CMDS[i].s !== v) { termSuggest.textContent = GIT_CMDS[i].s.slice(v.length); break; }
        }
    });

    btnClear.addEventListener('click', () => { termHistory.innerHTML = ''; });

    /* ---------------------------------------------------------
       6. COMMANDES SHELL & GIT
       --------------------------------------------------------- */
    const GIT_CMDS = [
        'git init', 'git status', 'git add .', 'git add ', 'git commit -m ', 'git log', 'git log --oneline --graph',
        'git diff', 'git branch', 'git branch ', 'git branch -d ', 'git branch -D ',
        'git switch ', 'git switch -c ', 'git checkout ', 'git checkout -b ', 'git merge ',
        'git push', 'git push -u origin ', 'git push origin --delete ', 'git pull', 'git fetch',
        'git remote -v', 'git remote add origin ', 'git remote remove ',
        'git stash', 'git stash pop', 'git stash list',
        'git reset --soft HEAD~', 'git reset --hard HEAD~', 'git reset --hard ', 'git revert ',
        'git rebase ', 'git cherry-pick ', 'git reflog', 'git commit --amend'
    ];

    function processCmd(raw) {
        addLine(`<span style="color:#4ec9b0">${termPrompt.textContent}</span>${raw}`, 'cmd');
        const parts = raw.split(/\s+/);
        const cmd = parts[0];

        if (cmd === 'clear') { termHistory.innerHTML = ''; return; }
        if (cmd === 'exit') { addLine('Impossible de fermer le terminal intégré.', 'err'); return; }
        if (cmd === 'help') { return cmdHelp(); }
        
        // Shell basics
        if (cmd === 'pwd') { addLine(`/home/${state.user}/${state.repo}`, 'info'); return; }
        if (cmd === 'ls' || cmd === 'ls -a') {
            let list = Object.keys(state.vfs);
            if (cmd === 'ls -a') list = ['.', '..', '.git', ...list];
            addLine(list.join('  '), 'info'); return;
        }
        if (cmd === 'mkdir' || cmd === 'mkdir -p') {
            const dir = parts[parts.length - 1];
            if (!dir) { addLine('mkdir: opérande manquant', 'err'); return; }
            if (!state.vfs[dir]) { state.vfs[dir] = { content: '', tracked: false, staged: false }; addLine(`Dossier ${dir} créé.`, 'ok'); renderExplorer(); }
            else addLine(`mkdir: ne peut pas créer le répertoire '${dir}': Le fichier existe`, 'err');
            return;
        }
        if (cmd === 'touch') {
            const file = parts[1];
            if (!file) { addLine('touch: opérande manquant', 'err'); return; }
            if (!state.vfs[file]) { state.vfs[file] = { content: '', tracked: false, staged: false }; addLine(`Fichier ${file} créé.`, 'ok'); renderExplorer(); }
            return;
        }
        if (cmd === 'rm' || cmd === 'rm -r') {
            const target = parts[parts.length - 1];
            if (!target || !state.vfs[target]) { addLine(`rm: ne peut pas supprimer '${target}': Aucun fichier ou dossier de ce type`, 'err'); return; }
            delete state.vfs[target];
            if (state.ui.activeFile === target) closeTab(target);
            addLine(`'${target}' supprimé`, 'ok'); renderExplorer(); return;
        }
        if (cmd === 'cat') {
            const file = parts[1];
            if (!file || !state.vfs[file]) { addLine(`cat: ${file}: Aucun fichier ou dossier de ce type`, 'err'); return; }
            addLine(state.vfs[file].content.replace(/</g, '&lt;').replace(/>/g, '&gt;'), 'info'); return;
        }

        // Git commands
        if (cmd !== 'git') { addLine(`bash: ${cmd}: commande non trouvée`, 'err'); return; }
        const sub = parts[1];

        if (sub === 'init') return cmdInit();
        if (sub === 'status') return cmdStatus();
        if (sub === 'add') return cmdAdd(parts);
        if (sub === 'commit') return cmdCommit(parts, raw);
        if (sub === 'log') return cmdLog();
        if (sub === 'diff') return cmdDiff();
        if (sub === 'branch') return cmdBranch(parts);
        if (sub === 'switch' || sub === 'checkout') return cmdSwitch(parts);
        if (sub === 'merge') return cmdMerge(parts);
        if (sub === 'push') return cmdPush(parts);
        if (sub === 'pull') return cmdPull();
        if (sub === 'fetch') return addLine('Récupération depuis origin... (simulé)', 'ok');
        if (sub === 'remote') return cmdRemote(parts);
        if (sub === 'stash') return cmdStash(parts);
        if (sub === 'reset') return cmdReset(parts);
        if (sub === 'revert') return cmdRevert(parts);
        if (sub === 'rebase') return addLine(`Rebase de ${state.git.branch} sur ${parts[2]}... (simulé)`, 'ok');
        if (sub === 'cherry-pick') return addLine('Cherry-pick simulé.', 'ok');
        if (sub === 'reflog') return cmdReflog();

        // Erreurs spécifiques
        if (sub === 'remote' && parts[2] === 'origin' && parts[3]) {
            addLine('✖ Syntaxe incorrecte.', 'err'); addLine('→ Utilise : git remote add origin [url]', 'warn'); return;
        }
        
        addLine(`git: '${sub}' n'est pas une commande git.`, 'err');
        // Levenshtein basique
        let minD = Infinity, best = '';
        GIT_CMDS.forEach(c => { const d = levenshtein(raw, c); if(d<minD){minD=d; best=c;} });
        if(minD <= 6) addLine(`→ Voulais-tu dire : <span style="color:#00e5ff">${best}</span> ?`, 'warn');
    }

    function levenshtein(a,b){ if(!a.length)return b.length;if(!b.length)return a.length;const m=[];for(let i=0;i<=b.length;i++)m[i]=[i];for(let j=0;j<=a.length;j++)m[0][j]=j;for(let i=1;i<=b.length;i++)for(let j=1;j<=a.length;j++)m[i][j]=b[i-1]===a[j-1]?m[i-1][j-1]:Math.min(m[i-1][j-1]+1,m[i][j-1]+1,m[i-1][j]+1);return m[b.length][a.length]; }

    /* ---------------------------------------------------------
       7. EXÉCUTION GIT
       --------------------------------------------------------- */
    function cmdInit() {
        if(state.git.initialized) { addLine('Dépôt déjà initialisé.', 'warn'); return; }
        state.git.initialized = true;
        Object.values(state.vfs).forEach(f => { f.tracked = false; f.staged = false; });
        addLine('Dépôt Git initialisé dans ~/'.replace('~/', `~/${state.repo}/.git/`), 'ok');
        renderExplorer(); if(state.tutorial.active) advanceTutorial();
    }

    function cmdStatus() {
        if(!state.git.initialized) { addLine('fatal: not a git repository', 'err'); return; }
        addLine(`Sur la branche <span style="color:${getBranchColor(state.git.branch)}">${state.git.branch}</span>`, 'info');
        let staged=0, untracked=0, modified=0;
        for(const [name, f] of Object.entries(state.vfs)) {
            if(!f.tracked && !f.staged) untracked++;
            else if(f.staged) staged++;
            else if(f.content !== state.getLastCommittedContent(name)) modified++;
        }
        if(staged) { addLine('Modifications qui seront validées :', 'warn'); for(const [n,f] of Object.entries(state.vfs)) if(f.staged) addLine(`  <span style="color:#4ec9b0">nouveau fichier : ${n}</span>`,'info'); }
        if(modified) { addLine('Modifications non indexées :', 'warn'); for(const [n,f] of Object.entries(state.vfs)) if(f.tracked && !f.staged && f.content !== state.getLastCommittedContent(n)) addLine(`  <span style="color:#e2c08d">modifié : ${n}</span>`,'info'); }
        if(untracked) { addLine('Fichiers non suivis :', 'warn'); for(const [n,f] of Object.entries(state.vfs)) if(!f.tracked && !f.staged) addLine(`  <span style="color:#858585">${n}</span>`,'info'); }
        if(!staged && !modified && !untracked) addLine('Rien à committer, arbre de travail propre.', 'ok');
    }

    function cmdAdd(parts) {
        if(!state.git.initialized) { addLine('fatal: not a git repository', 'err'); return; }
        const target = parts[2];
        for(const [name, f] of Object.entries(state.vfs)) {
            if(target === '.' || name === target) {
                f.staged = true;
                if(!f.tracked) f.tracked = true; // Deviendra tracked au commit
            }
        }
        addLine('Fichiers indexés.', 'ok'); renderExplorer(); 
        if(state.tutorial.active && (state.tutorial.step === 2 || state.tutorial.step === 5 || state.tutorial.step === 11 || state.tutorial.step === 15)) advanceTutorial();
    }

    function cmdCommit(parts, raw) {
        if(!state.git.initialized) { addLine('fatal: not a git repository', 'err'); return; }
        const hasStaged = Object.values(state.vfs).some(f => f.staged);
        if(!hasStaged) { addLine('Rien à committer. Fais "git add" d\'abord.', 'err'); return; }
        const msg = raw.match(/"(.+?)"/)?.[1] || raw.match(/'(.+?)'/)?.[1] || 'update';
        const hash = genHash();
        const parents = state.git.headIdx >= 0 ? [state.git.commits[state.git.headIdx].hash] : [];
        
        // Sauvegarder le contenu des fichiers stagés
        const filesSnap = {};
        for(const [name, f] of Object.entries(state.vfs)) if(f.staged) filesSnap[name] = f.content;

        state.git.commits.push({ hash, msg, branch: state.git.branch, parents, isMerge: false, time: now(), files: filesSnap });
        state.git.headIdx = state.git.commits.length - 1;
        
        // Mettre à jour VFS
        for(const [name, f] of Object.entries(state.vfs)) if(f.staged) f.staged = false;

        addLine(`[${state.git.branch} ${hash}] ${msg}`, 'ok');
        addLine(` ${Object.keys(filesSnap).length} fichier(s) modifié(s)`, 'info');
        renderExplorer(); drawGraph(); 
        if(state.tutorial.active && (state.tutorial.step === 3 || state.tutorial.step === 6 || state.tutorial.step === 12 || state.tutorial.step === 16)) advanceTutorial();
    }

    function cmdLog() {
        if(!state.git.commits.length) { addLine('Aucun commit.', 'info'); return; }
        state.git.commits.slice().reverse().forEach(c => {
            const head = state.git.commits[state.git.headIdx].hash === c.hash ? ` (HEAD -> ${c.branch})` : ` (${c.branch})`;
            addLine(`<span style="color:#00e5ff">${c.hash}</span>${head} ${c.msg}`, 'info');
        });
    }

    function cmdDiff() {
        addLine('diff --git a/index.html b/index.html', 'info');
        addLine('<span style="color:#f44747">- ancienne ligne</span>', 'err');
        addLine('<span style="color:#4ec9b0">+ nouvelle ligne</span>', 'ok');
    }

    function cmdBranch(parts) {
        if(parts[2] === '-d' || parts[2] === '-D') {
            const name = parts[3]; if(name === state.git.branch) { addLine('Impossible de supprimer la branche active.', 'err'); return; }
            state.git.branches = state.git.branches.filter(b => b.name !== name);
            addLine(`Branche ${name} supprimée.`, 'ok');
        } else if (parts[2]) {
            if(state.git.branches.find(b=>b.name===parts[2])) { addLine(`Branche ${parts[2]} existe déjà.`,'err'); return; }
            state.git.branches.push({ name: parts[2], color: getBranchColor(parts[2]), track: false });
            addLine(`Branche ${parts[2]} créée.`, 'ok');
            if(state.tutorial.active && state.tutorial.step === 8) advanceTutorial();
        } else {
            state.git.branches.forEach(b => addLine(`  ${b.name === state.git.branch ? '* ' : '  '}<span style="color:${getBranchColor(b.name)}">${b.name}</span>`,'info'));
        }
        renderGithub(); drawGraph();
    }

    function cmdSwitch(parts) {
        const isCreate = parts[1] === 'switch' ? parts[2] === '-c' : parts[2] === '-b';
        const name = isCreate ? parts[3] : parts[2];
        if(!name) return;
        
        if(isCreate) {
            if(state.git.branches.find(b=>b.name===name)) { addLine(`Branche ${name} existe.`,'err'); return; }
            state.git.branches.push({ name, color: getBranchColor(name), track: false });
            addLine(`Branche ${name} créée et basculée.`, 'ok');
            if(state.tutorial.active && state.tutorial.step === 8) advanceTutorial();
        } else {
            if(!state.git.branches.find(b=>b.name===name)) { addLine(`Branche ${name} inexistante.`,'err'); return; }
            addLine(`Basculé sur ${name}.`, 'ok');
            if(state.tutorial.active && state.tutorial.step === 13) advanceTutorial();
        }
        state.git.branch = name; updatePrompt(); sbBranch.textContent = `⎇ ${name}`; renderExplorer();
    }

    function cmdMerge(parts) {
        const name = parts[2];
        if(!state.git.branches.find(b=>b.name===name)) { addLine(`Branche ${name} inexistante.`,'err'); return; }
        const hash = genHash();
        const parents = [state.git.commits[state.git.headIdx].hash];
        const targetCommits = state.git.commits.filter(c=>c.branch===name);
        if(targetCommits.length) parents.push(targetCommits[targetCommits.length-1].hash);
        
        const mergedFiles = {}; 
        for(const c of state.git.commits) if(c.branch===name || c.branch===state.git.branch) Object.assign(mergedFiles, c.files);

        state.git.commits.push({ hash, msg: `Merge branch '${name}'`, branch: state.git.branch, parents, isMerge: true, time: now(), files: mergedFiles });
        state.git.headIdx = state.git.commits.length - 1;
        
        // Appliquer les changements fusionnés au VFS
        for(const [name, content] of Object.entries(mergedFiles)) {
            if(state.vfs[name]) state.vfs[name].content = content;
        }
        renderEditor(); renderExplorer();

        addLine(`Merge fait par la stratégie 'ort'.`, 'ok');
        if(state.tutorial.active && (state.tutorial.step === 17 || state.tutorial.step === 20)) advanceTutorial();
        drawGraph();
    }

    function cmdPush(parts) {
        if(parts[2] === '-u' && parts[3] === 'origin') {
            const name = parts[4] || state.git.branch;
            const b = state.git.branches.find(b=>b.name===name); if(b) b.track = true;
        }
        if(!state.git.branches.find(b=>b.name===state.git.branch).track) { addLine('Branche non trackée. Utilise git push -u origin [branche].','err'); return; }
        
        // Sync vers remote
        state.git.commits.forEach(c => { if(!state.git.remoteCommits.find(r=>r.hash===c.hash)) state.git.remoteCommits.push({...c}); });
        addLine(`Poussé vers origin/${state.git.branch}.`, 'ok');
        renderGithub();
        if(state.tutorial.active && (state.tutorial.step === 7 || state.tutorial.step === 21)) advanceTutorial();
    }

    function cmdPull() {
        if(!state.git.remotes.origin) { addLine('Aucun remote origin.','err'); return; }
        // Simuler la récup du bouton GitHub
        if(state._ghEditPending) {
            state.vfs['index.html'].content += '\n<p>Modifié depuis GitHub</p>\n';
            addLine('Mise à jour depuis origin/main.', 'ok');
            addLine('Fichier index.html modifié par le serveur distant.', 'warn');
            state._ghEditPending = false;
            ghEditBtn.classList.add('hidden');
            renderEditor(); renderExplorer();
            if(state.tutorial.active && state.tutorial.step === 9) advanceTutorial();
        } else {
            addLine('Déjà à jour.', 'ok');
        }
    }

    function cmdRemote(parts) {
        if(parts[2] === 'add' && parts[3] === 'origin' && parts[4]) {
            state.git.remotes.origin = parts[4];
            addLine(`Remote origin ajouté -> ${parts[4]}`, 'ok');
            if(state.tutorial.active && state.tutorial.step === 1) advanceTutorial();
        } else if (!parts[2] || parts[2] === '-v') {
            for(const [k,v] of Object.entries(state.git.remotes)) addLine(`${k}\t${v} (fetch/push)`,'info');
            if(!Object.keys(state.git.remotes).length) addLine('Aucun remote.','info');
        }
    }

    function cmdStash(parts) {
        if(parts[2]==='pop') { addLine('Stash restauré.','ok'); }
        else if(parts[2]==='list') { addLine('Aucun stash.','info'); }
        else { addLine('Changements mis en stash.','ok'); }
    }

    function cmdReset(parts) {
        const mode = parts[2]; const target = parts[3];
        if(mode === '--soft' && target && target.startsWith('HEAD~')) {
            const n = parseInt(target.split('~')[1]);
            if(n > state.git.commits.length) { addLine('Pas assez de commits.','err'); return; }
            state.git.commits.splice(state.git.commits.length - n, n); state.git.headIdx = state.git.commits.length - 1;
            addLine(`HEAD réinitialisé. ${n} commit(s) annulé(s) (soft).`, 'ok');
            if(state.tutorial.active && state.tutorial.step === 18) advanceTutorial();
        } else if(mode === '--hard' && target && target.startsWith('HEAD~')) {
            const n = parseInt(target.split('~')[1]);
            if(n > state.git.commits.length) { addLine('Pas assez de commits.','err'); return; }
            state.git.commits.splice(state.git.commits.length - n, n); state.git.headIdx = state.git.commits.length - 1;
            addLine(`HEAD réinitialisé. ${n} commit(s) supprimé(s) (hard).`, 'err');
            if(state.tutorial.active && state.tutorial.step === 19) advanceTutorial();
        } else { addLine('Syntaxe incorrecte. Ex: git reset --soft HEAD~1','err'); }
        renderExplorer(); drawGraph();
    }

    function cmdRevert(parts) {
        const hash = parts[2];
        const orig = state.git.commits.find(c=>c.hash===hash);
        if(!orig) { addLine('Commit introuvable.','err'); return; }
        const newHash = genHash();
        state.git.commits.push({ hash: newHash, msg: `Revert "${orig.msg}"`, branch: state.git.branch, parents: [state.git.commits[state.git.headIdx].hash], isMerge: false, time: now(), files: {...state.git.commits[state.git.headIdx].files} });
        state.git.headIdx = state.git.commits.length - 1;
        addLine(`Commit de revert créé : ${newHash}`, 'ok');
        if(state.tutorial.active && state.tutorial.step === 17.5) advanceTutorial();
        drawGraph();
    }

    function cmdReflog() { state.git.commits.forEach((c,i) => addLine(`${c.hash} HEAD@{${i}}: ${c.msg}`,'info')); }
    function cmdHelp() { addLine('--- COMMANDES ---', 'sys'); GIT_CMDS.forEach(c => addLine(c, 'info')); addLine('Shell: pwd, ls, ls -a, touch, mkdir, rm -r, cat, clear, exit', 'info'); }

    /* ---------------------------------------------------------
       8. TUTORIAL GUIDÉ (SANS BUG)
       --------------------------------------------------------- */
    const TUTORIAL_TEXTS = [
        { id: 0, title: 'Bienvenue', text: 'Bienvenue ! Ce workspace simule un vrai environnement de développement.<br>Tu as deux fichiers : <code>index.html</code> et <code>style.css</code>.<br><br><strong>Étape 1 :</strong> Initialise Git.' },
        { id: 1, title: 'Remote', text: 'Lie ce dossier à ton GitHub simulé.<br><code>git remote add origin https://github.com/${user}/${repo}.git</code>' },
        { id: 2, title: 'Add', text: 'Prépare les fichiers pour le commit.' },
        { id: 3, title: 'Commit 1', text: 'Fais ton premier commit !<br><code>git commit -m "initial commit"</code>' },
        { id: 4, title: 'Édition', text: 'Ouvre <code>index.html</code> dans l\'explorateur de fichiers (à gauche).<br>Ajoute un paragraphe : <code>&lt;p&gt;Mon premier texte&lt;/p&gt;</code><br><br>(Le tuto avancera tout seul quand tu l\'auras fait).' },
        { id: 5, title: 'Add 2', text: 'Tu as modifié index.html (tu vois le "M" dans Modifications).<br>Indexe-le.' },
        { id: 6, title: 'Commit 2', text: 'Enregistre cette modification.' },
        { id: 7, title: 'Push', text: 'Envoie ton travail sur GitHub (pense au tracking).<br><code>git push -u origin main</code>' },
        { id: 8, title: 'Branche', text: 'Crée une nouvelle branche "junior" et va-y.<br><code>git switch -c junior</code>' },
        { id: 9, title: 'Wait Github', text: 'Cliquons sur le bouton "Simuler modification GitHub" dans le panneau GitHub (à droite), puis fais un <code>git pull</code> pour comprendre le local vs le distant.' },
        { id: 10, title: 'Edit Junior', text: 'Sur cette branche, modifie <code>index.html</code> : ajoute <code>&lt;p&gt;fait depuis la deuxième branch&lt;/p&gt;</code>.' },
        { id: 11, title: 'Add Junior', text: 'Indexe tes changements sur junior.' },
        { id: 12, title: 'Commit Junior', text: 'Commit sur junior.' },
        { id: 13, title: 'Retour Main', text: 'Retourne sur la branche principale.<br><code>git switch main</code>' },
        { id: 14, title: 'Ajout Lien', text: 'Dans index.html, ajoute un lien : <code>&lt;a href="#"&gt;Mon lien&lt;/a&gt;</code> en bas du fichier.' },
        { id: 15, title: 'Pre-Merge', text: 'Indexe ton lien.' },
        { id: 16, title: 'Commit Lien', text: 'Commit le lien.' },
        { id: 17, title: 'Merge', text: 'Fusionne junior dans main.<br><code>git merge junior</code><br>Observe le graphe !' },
        { id: 17.5, title: 'Défusion', text: 'Annulons ce merge proprement.<br>Trouve le hash du merge avec <code>git log</code>, puis fais <code>git revert [hash]</code>.' },
        { id: 18, title: 'Reset Soft', text: 'Reculons d\'un commit sans perdre le code.<br><code>git reset --soft HEAD~1</code>' },
        { id: 19, title: 'Reset Hard', text: 'Supprimons un commit définitivement.<br><code>git reset --hard HEAD~1</code>' },
        { id: 20, title: 'Re-Fusion', text: 'Refaisons la fusion proprement.<br><code>git merge junior</code>' },
        { id: 21, title: 'Final Push', text: 'Envoie le résultat final sur GitHub !' },
        { id: 22, title: 'Exercices', text: 'Bravo ! Tu maîtrises le flux de base.<br><strong>Exercices :</strong><br>- Fais un <code>git stash</code>, change de branche, reviens et fais <code>git stash pop</code><br>- Utilise <code>git log --oneline --graph</code><br>- Essaie <code>git reflog</code><br>- Crée une branche "gulu", modifie un fichier, merge-la.' }
    ];

    function renderTutorial() {
        if(!state.tutorial.active) return;
        const step = TUTORIAL_TEXTS[state.tutorial.step];
        if(!step) { guideBody.innerHTML = '<span class="g-step">Terminé !</span>Explore librement.'; return; }
        let txt = step.text.replace('${user}', state.user).replace('${repo}', state.repo);
        guideBody.innerHTML = `<span class="g-step">${step.title}</span><div class="g-hint">${txt}</div>`;
    }

    function advanceTutorial() {
        if(!state.tutorial.active) return;
        state.tutorial.step++;
        renderTutorial();
    }

    chkGuide.addEventListener('change', () => {
        state.tutorial.active = chkGuide.checked;
        if(state.tutorial.active) { guidePanel.classList.remove('hidden'); state.tutorial.step = 0; renderTutorial(); }
        else { guidePanel.classList.add('hidden'); }
    });
    btnCloseGuide.addEventListener('click', () => { state.tutorial.active = false; chkGuide.checked = false; guidePanel.classList.add('hidden'); });

    // Bouton edition GitHub
    ghEditBtn.addEventListener('click', () => {
        state._ghEditPending = true;
        addLine('[SIMULATION] Un collaborateur a modifié index.html sur GitHub.', 'warn');
        if(state.tutorial.active && state.tutorial.step === 9) renderTutorial(); // met à jour le texte pour dire de faire pull
    });

    // Init observer pour le graph
    setTimeout(() => { if(graphContainer) resizeObserver.observe(graphContainer); }, 1000);

})();