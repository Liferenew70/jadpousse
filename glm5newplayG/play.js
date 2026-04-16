/* =========================================================
   GitPlay — play.js
   Moteur complet : VFS, Terminal, Git, UI, Tutoriel
   ========================================================= */
(function () {
    'use strict';

    /* ---------------------------------------------------------
       1. ÉTAT GLOBAL
       --------------------------------------------------------- */
    const state = {
        user: '', repo: '',
        vfs: {},
        git: {
            initialized: false, branch: 'main',
            branches: [{ name: 'main', color: '#4ec9b0' }],
            commits: [], remoteCommits: [], headIdx: -1,
            remotes: {}, stash: []
        },
        ui: { activeFile: null, openTabs: [], mobilePanel: 'explorer' },
        tutorial: { active: false, step: 0 },
        cmdHistory: [], histIdx: -1,
        _ghEditPending: false
    };

    const genHash = () => Math.random().toString(16).substr(2, 7);
    const now = () => { const d = new Date(); return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`; };
    const getBranchColor = n => n === 'main' ? '#4ec9b0' : n === 'junior' ? '#dcdcaa' : '#569cd6';
    const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    
    function getLastContent(name) {
        if (!state.git.initialized) return state.vfs[name]?.content || '';
        for (let i = state.git.commits.length - 1; i >= 0; i--) {
            if (state.git.commits[i].files[name] !== undefined) return state.git.commits[i].files[name];
        }
        return '';
    }

    /* ---------------------------------------------------------
       2. DOM ELEMENTS
       --------------------------------------------------------- */
    const $ = id => document.getElementById(id);
    const $$ = sel => document.querySelectorAll(sel);

    const dom = {
        onbOverlay: $('onboarding-overlay'), onbUser: $('onb-user'), onbRepo: $('onb-repo'),
        btnLaunch: $('btn-launch'), onbErr: $('onb-err'),
        guidePanel: $('guide-panel'), guideBody: $('guide-body'), btnGuideClose: $('btn-guide-close'),
        chkGuide: $('chk-guide'),
        btnTheme: $('btn-theme'), iconSun: $('theme-icon-sun'), iconMoon: $('theme-icon-moon'),
        tbRepoName: $('tb-repo-name'), expFolderName: $('exp-folder-name'),
        fileTree: $('file-tree'), changesList: $('changes-list'), changesCount: $('exp-changes-count'), changesEmpty: $('changes-empty'),
        editorTabs: $('editor-tabs'), codeArea: $('code-area'), editorWelcome: $('editor-welcome'),
        lineNums: $('line-nums'), editorPos: $('editor-pos'), editorLang: $('editor-lang'),
        graphWrap: $('graph-wrap'), canvas: $('git-graph-canvas'),
        termHistory: $('term-history'), termInput: $('term-input'), termPrompt: $('term-prompt'), termSuggest: $('term-suggest'),
        btnClearTerm: $('btn-clear-term'),
        ghUserName: $('gh-user-name'), ghRepoName: $('gh-repo-name'),
        ghFiles: $('gh-files'), ghCommitsList: $('gh-commits-list'), ghBranchesList: $('gh-branches-list'),
        ghCountC: $('gh-count-c'), ghCountB: $('gh-count-b'), ghSimBtn: $('gh-sim-btn'),
        rh1: $('resize-h1'), rh2: $('resize-h2'), rv1: $('resize-v1'), rv2: $('resize-v2')
    };

    const ctxG = dom.canvas.getContext('2d');

    /* ---------------------------------------------------------
       3. ONBOARDING
       --------------------------------------------------------- */
    function checkOnb() {
        dom.btnLaunch.disabled = !(dom.onbUser.value.trim() && dom.onbRepo.value.trim());
    }
    dom.onbUser.addEventListener('input', checkOnb);
    dom.onbRepo.addEventListener('input', checkOnb);

    dom.btnLaunch.addEventListener('click', () => {
        state.user = dom.onbUser.value.trim().replace(/\s+/g, '-');
        state.repo = dom.onbRepo.value.trim().replace(/\s+/g, '-');
        if (!/^[a-zA-Z0-9_-]+$/.test(state.user) || !/^[a-zA-Z0-9_.-]+$/.test(state.repo)) {
            dom.onbErr.textContent = 'Caractères invalides (lettres, chiffres, - _ .)'; return;
        }
        dom.onbOverlay.classList.add('hidden');
        
        state.vfs = {
            'index.html': { content: '<h1>Mon Super Site</h1>\n', tracked: false, staged: false },
            'style.css': { content: 'body {\n  background: #fff;\n  color: #333;\n}\n', tracked: false, staged: false }
        };

        dom.tbRepoName.textContent = state.repo;
        dom.expFolderName.textContent = state.repo.toUpperCase();
        dom.ghUserName.textContent = state.user;
        dom.ghRepoName.textContent = state.repo;

        updatePrompt();
        renderExplorer();
        renderGithub();
        dom.termInput.disabled = false;
        dom.termInput.focus();
        
        addLine(`Workspace "${state.repo}" prêt.`, 'sys');
        addLine('Tape <code>help</code> pour voir les commandes disponibles.', 'info');
    });

    /* ---------------------------------------------------------
       4. UI UPDATES
       --------------------------------------------------------- */
    function updatePrompt() {
        dom.termPrompt.textContent = `${state.user}@${state.git.branch}:~/${state.repo}$ `;
    }

    function renderExplorer() {
        let treeHtml = '', changesHtml = '', changeCount = 0;
        const files = Object.keys(state.vfs);
        dom.fileTree.innerHTML = files.length ? files.map(name => {
            const isActive = state.ui.activeFile === name ? ' active' : '';
            const icon = name.endsWith('.html') ? '🌐' : name.endsWith('.css') ? '🎨' : name.endsWith('.js') ? '⚡' : '📄';
            return `<div class="exp-file${isActive}" data-file="${name}"><span class="exp-file-icon">${icon}</span><span>${name}</span></div>`;
        }).join('') : '<div style="padding:6px 12px;font-size:0.7rem;color:var(--text-muted)">Vide</div>';

        for (const [name, f] of Object.entries(state.vfs)) {
            if (!f.tracked && !f.staged) { changesHtml += `<div class="exp-change-row"><span class="exp-change-letter u">U</span><span>${name}</span></div>`; changeCount++; }
            else if (f.staged) { changesHtml += `<div class="exp-change-row"><span class="exp-change-letter a">A</span><span>${name}</span></div>`; changeCount++; }
            else if (f.content !== getLastContent(name)) { changesHtml += `<div class="exp-change-row"><span class="exp-change-letter m">M</span><span>${name}</span></div>`; changeCount++; }
        }
        
        dom.changesList.innerHTML = changeCount ? changesHtml : '<div id="changes-empty">Aucune modification</div>';
        dom.changesCount.textContent = changeCount;

        dom.fileTree.querySelectorAll('.exp-file').forEach(el => {
            el.addEventListener('click', () => openFile(el.dataset.file));
        });
    }

    function openFile(name) {
        if (!state.ui.openTabs.includes(name)) state.ui.openTabs.push(name);
        state.ui.activeFile = name;
        renderTabs(); renderEditor(); renderExplorer();
    }

    function renderTabs() {
        dom.editorTabs.innerHTML = state.ui.openTabs.map(name => {
            const isActive = name === state.ui.activeFile ? ' active' : '';
            let badge = '';
            const f = state.vfs[name];
            if (f && !f.tracked && !f.staged) badge = '<span class="editor-tab-badge u">U</span>';
            else if (f && f.staged) badge = '<span class="editor-tab-badge a">A</span>';
            else if (f && f.content !== getLastContent(name)) badge = '<span class="editor-tab-badge m">M</span>';
            
            return `<div class="editor-tab${isActive}" data-file="${name}">${name}${badge}<span class="close-tab" data-close="${name}">&#10005;</span></div>`;
        }).join('');

        dom.editorTabs.querySelectorAll('.editor-tab').forEach(el => {
            el.addEventListener('click', e => {
                if (e.target.dataset.close) closeTab(e.target.dataset.close);
                else openFile(el.dataset.file);
            });
        });
    }

    function closeTab(name) {
        state.ui.openTabs = state.ui.openTabs.filter(t => t !== name);
        if (state.ui.activeFile === name) state.ui.activeFile = state.ui.openTabs[0] || null;
        renderTabs(); renderEditor(); renderExplorer();
    }

    function renderEditor() {
        if (state.ui.activeFile && state.vfs[state.ui.activeFile]) {
            dom.editorWelcome.style.display = 'none';
            dom.codeArea.style.display = 'block';
            dom.lineNums.style.display = 'block';
            dom.codeArea.disabled = false;
            dom.codeArea.value = state.vfs[state.ui.activeFile].content;
            dom.editorLang.textContent = state.ui.activeFile.split('.').pop().toUpperCase();
            updateLineNumbers();
        } else {
            dom.editorWelcome.style.display = 'flex';
            dom.codeArea.style.display = 'none';
            dom.lineNums.style.display = 'none';
            dom.codeArea.disabled = true;
            dom.editorPos.textContent = 'Ln 1, Col 1';
            dom.editorLang.textContent = 'Text';
        }
    }

    function updateLineNumbers() {
        const lines = dom.codeArea.value.split('\n').length;
        dom.lineNums.innerHTML = Array.from({length: lines}, (_, i) => `<div>${i + 1}</div>`).join('');
    }

    dom.codeArea.addEventListener('input', () => {
        if (state.ui.activeFile) {
            state.vfs[state.ui.activeFile].content = dom.codeArea.value;
            updateLineNumbers();
            renderExplorer();
            renderTabs();
            checkTutorialEdit();
        }
    });

    dom.codeArea.addEventListener('keyup', updateCursorPos);
    dom.codeArea.addEventListener('click', updateCursorPos);

    function updateCursorPos() {
        const val = dom.codeArea.value.substring(0, dom.codeArea.selectionStart);
        const lines = val.split('\n');
        dom.editorPos.textContent = `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}`;
    }

    /* ---------------------------------------------------------
       5. GRAPH CANVAS
       --------------------------------------------------------- */
    const ro = new ResizeObserver(() => drawGraph());
    ro.observe(dom.graphWrap);

    function drawGraph() {
        const rect = dom.graphWrap.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const dpr = window.devicePixelRatio || 1;
        dom.canvas.width = rect.width * dpr; dom.canvas.height = rect.height * dpr;
        dom.canvas.style.width = rect.width + 'px'; dom.canvas.style.height = rect.height + 'px';
        ctxG.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctxG.clearRect(0, 0, rect.width, rect.height);

        const commits = state.git.commits;
        if (!commits.length) {
            ctxG.fillStyle = '#3d4a60'; ctxG.font = '12px "JetBrains Mono"'; ctxG.textAlign = 'center';
            ctxG.fillText('Aucun commit', rect.width / 2, rect.height / 2); return;
        }

        const cols = {}; let cIdx = 0;
        [...new Set(commits.map(c => c.branch))].forEach(b => { cols[b] = cIdx++; });
        const colW = Math.min(60, (rect.width - 40) / Math.max(1, cIdx));
        const rowH = 36, startX = 30, startY = 20;

        commits.forEach((c, i) => {
            const x = startX + (cols[c.branch] || 0) * colW;
            const y = startY + i * rowH;
            const color = getBranchColor(c.branch);

            c.parents.forEach(pHash => {
                const pI = commits.findIndex(pc => pc.hash === pHash);
                if (pI > -1) {
                    const p = commits[pI]; const px = startX + (cols[p.branch] || 0) * colW; const py = startY + pI * rowH;
                    ctxG.beginPath(); ctxG.moveTo(px, py);
                    if (px === x) ctxG.lineTo(x, y);
                    else ctxG.bezierCurveTo(px, py + 15, x, y - 15, x, y);
                    ctxG.strokeStyle = '#2a3040'; ctxG.lineWidth = 2; ctxG.stroke();
                }
            });
            
            ctxG.beginPath(); ctxG.arc(x, y, c.isMerge ? 7 : 5, 0, Math.PI * 2);
            ctxG.fillStyle = color; ctxG.fill();
            if (c.isMerge) { ctxG.strokeStyle = '#0a0d12'; ctxG.lineWidth = 2; ctxG.stroke(); }

            ctxG.fillStyle = '#5a6a80'; ctxG.font = '9px "JetBrains Mono"'; ctxG.textAlign = 'left';
            ctxG.fillText(c.hash, x + 12, y + 3);
            ctxG.fillStyle = '#d0d7e2'; ctxG.font = '10px "Space Grotesk"';
            let msg = c.msg.length > 18 ? c.msg.substring(0, 18) + '...' : c.msg;
            ctxG.fillText(msg, x + 68, y + 3);
            
            if (i === state.git.headIdx) {
                ctxG.fillStyle = color; ctxG.font = 'bold 9px "JetBrains Mono"'; ctxG.fillText('HEAD', x + 12, y - 10);
            }
        });
    }

    /* ---------------------------------------------------------
       6. GITHUB UI
       --------------------------------------------------------- */
    function renderGithub() {
        let fHtml = '';
        for (const name in state.vfs) {
            const icon = name.endsWith('.html') ? '📄' : '🎨';
            fHtml += `<div class="gh-file-row"><span class="gh-file-name"><span class="gh-file-icon">${icon}</span> ${name}</span><span class="gh-file-status clean">Clean</span></div>`;
        }
        dom.ghFiles.innerHTML = fHtml;

        dom.ghCountC.textContent = state.git.remoteCommits.length;
        dom.ghCommitsList.innerHTML = state.git.remoteCommits.length ? state.git.remoteCommits.slice().reverse().map(c =>
            `<div class="gh-commit-row"><span class="gh-commit-hash">${c.hash}</span><span class="gh-commit-msg${c.isMerge ? ' merge' : ''}">${esc(c.msg)}</span><span class="gh-commit-time">${c.time}</span></div>`
        ).join('') : '<div class="gh-empty">Aucun commit poussé.</div>';

        const pushed = state.git.branches.filter(b => b.track);
        dom.ghCountB.textContent = pushed.length || 1;
        dom.ghBranchesList.innerHTML = state.git.branches.map(b =>
            `<div class="gh-branch-row${b.name === 'main' ? ' default' : ''}"><span class="gh-branch-icon">${b.name === 'main' ? '⭐' : '🌿'}</span><span class="gh-branch-name">${b.name}</span>${b.name === 'main' ? '<span class="gh-branch-badge def">Default</span>' : ''}</div>`
        ).join('');
    }

    dom.ghSimBtn.addEventListener('click', () => {
        state._ghEditPending = true;
        dom.ghSimBtn.classList.add('hidden');
        addLine('[SIMULATION] Un collaborateur a modifié index.html sur GitHub.', 'warn');
        addLine('Fais <code>git pull</code> pour récupérer les changements.', 'info');
    });

    $$('.gh-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            $$('.gh-tab').forEach(t => t.classList.remove('active'));
            $$('.gh-pane').forEach(p => p.classList.remove('active'));
            tab.classList.add('active');
            $(`#pane-${tab.dataset.tab}`).classList.add('active');
        });
    });

    /* ---------------------------------------------------------
       7. TERMINAL LOGIC
       --------------------------------------------------------- */
    function addLine(text, cls = '') {
        const d = document.createElement('div');
        d.className = `t-line ${cls}`;
        d.innerHTML = text;
        dom.termHistory.appendChild(d);
        dom.termHistory.scrollTop = dom.termHistory.scrollHeight;
    }

    dom.termInput.addEventListener('keydown', e => {
        if (e.key === 'Tab' && dom.termSuggest.textContent) {
            e.preventDefault(); dom.termInput.value += dom.termSuggest.textContent; dom.termSuggest.textContent = '';
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (state.histIdx < state.cmdHistory.length - 1) {
                state.histIdx++; dom.termInput.value = state.cmdHistory[state.cmdHistory.length - 1 - state.histIdx];
                dom.termInput.dispatchEvent(new Event('input'));
            }
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (state.histIdx > 0) {
                state.histIdx--; dom.termInput.value = state.cmdHistory[state.cmdHistory.length - 1 - state.histIdx];
            } else { state.histIdx = -1; dom.termInput.value = ''; }
            dom.termInput.dispatchEvent(new Event('input'));
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            const val = dom.termInput.value.trim();
            dom.termInput.value = ''; dom.termSuggest.textContent = '';
            if (val) { state.cmdHistory.push(val); state.histIdx = -1; processCmd(val); }
        }
    });

    dom.termInput.addEventListener('input', () => {
        const v = dom.termInput.value; dom.termSuggest.textContent = '';
        if (!v) return;
        const cmds = [...SHELL_CMDS, ...GIT_CMDS];
        for (let c of cmds) { if (c.startsWith(v) && c !== v) { dom.termSuggest.textContent = c.slice(v.length); break; } }
    });

    dom.btnClearTerm.addEventListener('click', () => { dom.termHistory.innerHTML = ''; });

    /* ---------------------------------------------------------
       8. COMMANDES
       --------------------------------------------------------- */
    const SHELL_CMDS = ['pwd', 'ls', 'ls -a', 'clear', 'exit', 'touch ', 'mkdir ', 'mkdir -p ', 'rm ', 'rm -r ', 'cat ', 'echo ', 'cd ', 'history'];
    const GIT_CMDS = [
        'git init', 'git status', 'git add .', 'git add ', 'git commit -m ', 'git log', 'git diff',
        'git branch', 'git branch ', 'git branch -d ', 'git switch ', 'git switch -c ',
        'git checkout ', 'git checkout -b ', 'git merge ', 'git push', 'git push -u origin ',
        'git pull', 'git fetch', 'git remote -v', 'git remote add origin ',
        'git stash', 'git stash pop', 'git stash list', 'git reset --soft HEAD~1',
        'git reset --hard HEAD~1', 'git revert ', 'git reflog', 'git rebase ',
        'git cherry-pick ', 'git commit --amend'
    ];

    function levenshtein(a, b) {
        if (!a.length) return b.length; if (!b.length) return a.length;
        const m = []; for (let i = 0; i <= b.length; i++) m[i] = [i];
        for (let j = 0; j <= a.length; j++) m[0][j] = j;
        for (let i = 1; i <= b.length; i++) for (let j = 1; j <= a.length; j++)
            m[i][j] = b[i - 1] === a[j - 1] ? m[i - 1][j - 1] : Math.min(m[i - 1][j - 1] + 1, m[i][j - 1] + 1, m[i - 1][j] + 1);
        return m[b.length][a.length];
    }

    function processCmd(raw) {
        addLine(`<span style="color:var(--green);font-weight:600">${dom.termPrompt.textContent}</span> ${esc(raw)}`, 'cmd');
        const parts = raw.split(/\s+/);
        const cmd = parts[0];

        if (cmd === 'clear') { dom.termHistory.innerHTML = ''; return; }
        if (cmd === 'exit') { addLine('Impossible de fermer le terminal intégré.', 'err'); return; }
        if (cmd === 'help') { return cmdHelp(); }
        if (cmd === 'history') { state.cmdHistory.forEach((c, i) => addLine(`  ${i + 1}  ${esc(c)}`, 'info')); return; }

        // Shell
        if (cmd === 'pwd') { addLine(`/home/${state.user}/${state.repo}`, 'info'); addLine('<span class="t-line-explain">→ Affiche le chemin complet du répertoire de travail actuel.</span>', 'info'); return; }
        if (cmd === 'ls' || cmd === 'ls') {
            let list = Object.keys(state.vfs);
            if (parts[1] === '-a') list = ['.', '..', '.git', ...list];
            addLine(list.join('  '), 'info');
            addLine('<span class="t-line-explain">→ Liste les fichiers du répertoire (' + (parts[1] === '-a' ? 'avec les fichiers cachés' : 'sans les fichiers cachés') + ').</span>', 'info');
            return;
        }
        if (cmd === 'mkdir') {
            const dir = parts[parts.length - 1];
            if (!dir) { addLine('mkdir: opérande manquant', 'err'); return; }
            if (!state.vfs[dir]) { state.vfs[dir] = { content: '', tracked: false, staged: false }; addLine(`Dossier '${dir}' créé.`, 'ok'); renderExplorer(); }
            else addLine(`mkdir: ne peut pas créer '${dir}': existe déjà`, 'err');
            addLine('<span class="t-line-explain">→ Crée un nouveau répertoire.</span>', 'info'); return;
        }
        if (cmd === 'touch') {
            const file = parts[1]; if (!file) { addLine('touch: opérande manquant', 'err'); return; }
            if (!state.vfs[file]) { state.vfs[file] = { content: '', tracked: false, staged: false }; addLine(`Fichier '${file}' créé.`, 'ok'); renderExplorer(); if(state.tutorial.active && state.tutorial.step === 11) advanceTutorial(); }
            else addLine(`Fichier '${file}' mis à jour.`, 'ok');
            addLine('<span class="t-line-explain">→ Crée un fichier vide ou met à jour sa date de modification.</span>', 'info'); return;
        }
        if (cmd === 'rm') {
            const target = parts[parts.length - 1];
            if (!target || !state.vfs[target]) { addLine(`rm: impossible de supprimer '${target}': inexistant`, 'err'); return; }
            delete state.vfs[target]; if (state.ui.activeFile === target) closeTab(target);
            addLine(`'${target}' supprimé.`, 'ok'); renderExplorer();
            addLine('<span class="t-line-explain">→ Supprime un fichier ou un répertoire.</span>', 'info'); return;
        }
        if (cmd === 'cat') {
            const file = parts[1]; if (!file || !state.vfs[file]) { addLine(`cat: ${file}: inexistant`, 'err'); return; }
            addLine(esc(state.vfs[file].content), 'info');
            addLine('<span class="t-line-explain">→ Affiche le contenu d\'un fichier.</span>', 'info'); return;
        }
        if (cmd === 'echo') {
            addLine(esc(parts.slice(1).join(' ')), 'info');
            addLine('<span class="t-line-explain">→ Affiche une ligne de texte.</span>', 'info'); return;
        }
        if (cmd === 'cd') { addLine('Pas de changement de répertoire dans cette simulation.', 'warn'); return; }

        // Git
        if (cmd !== 'git') {
            addLine(`bash: ${cmd}: commande non trouvée`, 'err');
            let minD = Infinity, best = '';
            [...SHELL_CMDS, ...GIT_CMDS].forEach(c => { const d = levenshtein(raw, c); if (d < minD) { minD = d; best = c; } });
            if (minD <= 4) addLine(`→ Voulais-tu dire : <code>${best}</code> ?`, 'warn');
            return;
        }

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
        if (sub === 'fetch') { addLine('Fetching origin...', 'ok'); addLine('<span class="t-line-explain">→ Télécharge les objets et les refs depuis un autre dépôt sans fusionner.</span>', 'info'); return; }
        if (sub === 'remote') return cmdRemote(parts);
        if (sub === 'stash') return cmdStash(parts);
        if (sub === 'reset') return cmdReset(parts);
        if (sub === 'revert') return cmdRevert(parts);
        if (sub === 'reflog') return cmdReflog();
        if (sub === 'rebase') { addLine(`Rebase simulé sur ${parts[2] || 'HEAD'}.`, 'ok'); addLine('<span class="t-line-explain">→ Réapplique les commits par-dessus un autre commit de base.</span>', 'info'); return; }
        if (sub === 'cherry-pick') { addLine(`Cherry-pick de ${parts[2]} simulé.`, 'ok'); addLine('<span class="t-line-explain">→ Applique les modifications introduites par un commit existant.</span>', 'info'); return; }
        
        addLine(`git: '${sub}' n'est pas une commande git.`, 'err');
        let minD = Infinity, best = '';
        GIT_CMDS.forEach(c => { const d = levenshtein(raw, c); if (d < minD) { minD = d; best = c; } });
        if (minD <= 5) addLine(`→ Voulais-tu dire : <code>${best}</code> ?`, 'warn');
    }

    function cmdHelp() {
        addLine('--- COMMANDES SHELL ---', 'sys');
        SHELL_CMDS.forEach(c => addLine(c, 'info'));
        addLine('--- COMMANDES GIT ---', 'sys');
        GIT_CMDS.forEach(c => addLine(c, 'info'));
    }

    /* ---------------------------------------------------------
       9. EXÉCUTION GIT
       --------------------------------------------------------- */
    function cmdInit() {
        if (state.git.initialized) { addLine('Dépôt déjà initialisé.', 'warn'); return; }
        state.git.initialized = true;
        addLine(`Dépôt Git initialisé dans ~/${state.repo}/.git/`, 'ok');
        addLine('<span class="t-line-explain">→ Crée un nouveau dépôt Git vide. Prêt à suivre tes fichiers.</span>', 'info');
        renderExplorer(); if (state.tutorial.active && state.tutorial.step === 1) advanceTutorial();
    }

    function cmdStatus() {
        if (!state.git.initialized) { addLine('fatal: not a git repository (init d\'abord)', 'err'); return; }
        addLine(`Sur la branche <span style="color:${getBranchColor(state.git.branch)};font-weight:bold">${state.git.branch}</span>`, 'info');
        let s = 0, u = 0, m = 0;
        for (const [n, f] of Object.entries(state.vfs)) {
            if (!f.tracked && !f.staged) u++;
            else if (f.staged) s++;
            else if (f.content !== getLastContent(n)) m++;
        }
        if (s) { addLine('Modifications qui seront validées :', 'warn'); for (const [n, f] of Object.entries(state.vfs)) if (f.staged) addLine(`  <span style="color:var(--green)">nouveau fichier : ${n}</span>`, 'info'); }
        if (m) { addLine('Modifications non indexées pour le commit :', 'warn'); for (const [n, f] of Object.entries(state.vfs)) if (f.tracked && !f.staged && f.content !== getLastContent(n)) addLine(`  <span style="color:var(--yellow)">modifié : ${n}</span>`, 'info'); }
        if (u) { addLine('Fichiers non suivis :', 'warn'); for (const [n] of Object.entries(state.vfs)) if (!state.vfs[n].tracked && !state.vfs[n].staged) addLine(`  <span style="color:var(--text-muted)">${n}</span>`, 'info'); }
        if (!s && !m && !u) addLine('Rien à committer, arbre de travail propre.', 'ok');
        addLine('<span class="t-line-explain">→ Affiche l\'état du répertoire de travail et de la zone de staging.</span>', 'info');
    }

    function cmdAdd(parts) {
        if (!state.git.initialized) { addLine('fatal: not a git repository', 'err'); return; }
        const target = parts[2];
        if (!target) { addLine('Nothing specified, nothing added.', 'err'); return; }
        for (const [name, f] of Object.entries(state.vfs)) {
            if (target === '.' || name === target) { f.staged = true; if (!f.tracked) f.tracked = true; }
        }
        addLine('Fichiers indexés (staged).', 'ok');
        addLine('<span class="t-line-explain">→ Ajoute le contenu des fichiers à l\'index (staging area) avant le commit.</span>', 'info');
        renderExplorer();
        if (state.tutorial.active && [3, 6, 13, 17].includes(state.tutorial.step)) advanceTutorial();
    }

    function cmdCommit(parts, raw) {
        if (!state.git.initialized) { addLine('fatal: not a git repository', 'err'); return; }
        if (!Object.values(state.vfs).some(f => f.staged)) { addLine('Rien à committer. Fais "git add" d\'abord.', 'err'); return; }
        const msg = raw.match(/"(.+?)"/)?.[1] || raw.match(/'(.+?)'/)?.[1] || 'update';
        const hash = genHash();
        const parents = state.git.headIdx >= 0 ? [state.git.commits[state.git.headIdx].hash] : [];
        const filesSnap = {};
        for (const [name, f] of Object.entries(state.vfs)) if (f.staged) filesSnap[name] = f.content;

        state.git.commits.push({ hash, msg, branch: state.git.branch, parents, isMerge: false, time: now(), files: filesSnap });
        state.git.headIdx = state.git.commits.length - 1;
        for (const f of Object.values(state.vfs)) f.staged = false;

        addLine(`[${state.git.branch} ${hash}] ${msg}`, 'ok');
        addLine(` ${Object.keys(filesSnap).length} fichier(s) modifié(s)`, 'info');
        addLine('<span class="t-line-explain">→ Enregistre les modifications de l\'index dans l\'historique du dépôt.</span>', 'info');
        renderExplorer(); renderEditor(); drawGraph();
        if (state.tutorial.active && [4, 7, 14, 18].includes(state.tutorial.step)) advanceTutorial();
    }

    function cmdLog() {
        if (!state.git.commits.length) { addLine('Aucun commit.', 'info'); return; }
        state.git.commits.slice().reverse().forEach(c => {
            const head = state.git.commits[state.git.headIdx].hash === c.hash ? ` <span style="color:var(--green)">(HEAD -> ${c.branch})</span>` : ` (${c.branch})`;
            addLine(`<span style="color:var(--cyan)">${c.hash}</span>${head} ${esc(c.msg)}`, 'info');
        });
        addLine('<span class="t-line-explain">→ Affiche l\'historique des commits de la branche courante.</span>', 'info');
    }

    function cmdDiff() {
        addLine('diff --git a/index.html b/index.html', 'info');
        addLine('<span style="color:var(--red)">- ancienne ligne</span>', 'err');
        addLine('<span style="color:var(--green)">+ nouvelle ligne</span>', 'ok');
        addLine('<span class="t-line-explain">→ Montre les différences entre l\'index et le répertoire de travail.</span>', 'info');
    }

    function cmdBranch(parts) {
        if (parts[2] === '-d' || parts[2] === '-D') {
            const name = parts[3]; if (!name) { addLine('branch: nom manquant.', 'err'); return; }
            if (name === state.git.branch) { addLine('Impossible de supprimer la branche active.', 'err'); return; }
            state.git.branches = state.git.branches.filter(b => b.name !== name);
            addLine(`Branche '${name}' supprimée.`, 'ok'); addLine('<span class="t-line-explain">→ Supprime une branche.</span>', 'info');
        } else if (parts[2]) {
            if (state.git.branches.find(b => b.name === parts[2])) { addLine(`Branche '${parts[2]}' existe déjà.`, 'err'); return; }
            state.git.branches.push({ name: parts[2], color: getBranchColor(parts[2]), track: false });
            addLine(`Branche '${parts[2]}' créée.`, 'ok'); addLine('<span class="t-line-explain">→ Crée une nouvelle branche sans y basculer.</span>', 'info');
            if (state.tutorial.active && state.tutorial.step === 10) advanceTutorial();
        } else {
            state.git.branches.forEach(b => addLine(`  ${b.name === state.git.branch ? '* ' : '  '}<span style="color:${getBranchColor(b.name)}">${b.name}</span>`, 'info'));
            addLine('<span class="t-line-explain">→ Liste les branches locales. * = branche courante.</span>', 'info');
        }
        drawGraph();
    }

    function cmdSwitch(parts) {
        const isCreate = parts[2] === '-c' || parts[2] === '-b';
        const name = isCreate ? parts[3] : parts[2];
        if (!name) { addLine('switch: nom de branche manquant.', 'err'); return; }
        if (isCreate) {
            if (state.git.branches.find(b => b.name === name)) { addLine(`Branche '${name}' existe.`, 'err'); return; }
            state.git.branches.push({ name, color: getBranchColor(name), track: false });
            addLine(`Branche '${name}' créée et basculée.`, 'ok'); addLine('<span class="t-line-explain">→ Crée et bascule immédiatement sur une nouvelle branche.</span>', 'info');
            if (state.tutorial.active && state.tutorial.step === 10) advanceTutorial();
        } else {
            if (!state.git.branches.find(b => b.name === name)) { addLine(`Branche '${name}' inexistante.`, 'err'); return; }
            addLine(`Basculé sur '${name}'.`, 'ok'); addLine('<span class="t-line-explain">→ Change de branche active et met à jour l\'arbre de travail.</span>', 'info');
            if (state.tutorial.active && state.tutorial.step === 15) advanceTutorial();
        }
        state.git.branch = name; updatePrompt(); renderExplorer(); renderEditor();
    }

    function cmdMerge(parts) {
        const name = parts[2]; if (!name) { addLine('merge: branche manquante.', 'err'); return; }
        if (!state.git.branches.find(b => b.name === name)) { addLine(`Branche '${name}' inexistante.`, 'err'); return; }
        const hash = genHash();
        const parents = [state.git.commits[state.git.headIdx].hash];
        const targetCommits = state.git.commits.filter(c => c.branch === name);
        if (targetCommits.length) parents.push(targetCommits[targetCommits.length - 1].hash);

        const mergedFiles = {};
        for (const c of state.git.commits) if (c.branch === name || c.branch === state.git.branch) Object.assign(mergedFiles, c.files);

        state.git.commits.push({ hash, msg: `Merge branch '${name}'`, branch: state.git.branch, parents, isMerge: true, time: now(), files: mergedFiles });
        state.git.headIdx = state.git.commits.length - 1;

        for (const [n, content] of Object.entries(mergedFiles)) { if (state.vfs[n]) state.vfs[n].content = content; }
        
        addLine(`Merge fait par la stratégie 'ort'.`, 'ok');
        addLine('<span class="t-line-explain">→ Fusionne une branche dans la branche courante. Les commits des deux branches sont reliés.</span>', 'info');
        renderEditor(); renderExplorer(); drawGraph();
        if (state.tutorial.active && state.tutorial.step === 19) advanceTutorial();
    }

    function cmdPush(parts) {
        if (parts[2] === '-u' && parts[3] === 'origin') {
            const name = parts[4] || state.git.branch;
            const b = state.git.branches.find(b => b.name === name); if (b) b.track = true;
        }
        if (!state.git.branches.find(b => b.name === state.git.branch)?.track) {
            addLine('Branche non trackée. Utilise <code>git push -u origin ' + state.git.branch + '</code>', 'err'); return;
        }
        state.git.commits.forEach(c => { if (!state.git.remoteCommits.find(r => r.hash === c.hash)) state.git.remoteCommits.push({ ...c }); });
        addLine(`Poussé vers origin/${state.git.branch}.`, 'ok');
        addLine('<span class="t-line-explain">→ Envoie les commits locaux vers le dépôt distant (GitHub).</span>', 'info');
        dom.ghSimBtn.classList.remove('hidden'); // Active le bouton après le premier push
        renderGithub();
        if (state.tutorial.active && state.tutorial.step === 8) advanceTutorial();
        if (state.tutorial.active && state.tutorial.step === 23) advanceTutorial();
    }

    function cmdPull() {
        if (!state.git.remotes.origin) { addLine('Aucun remote configuré.', 'err'); return; }
        if (state._ghEditPending) {
            state.vfs['index.html'].content += '\n<p>Modifié depuis GitHub</p>\n';
            addLine('Mise à jour depuis origin/main.', 'ok');
            addLine('<span class="t-line-explain">→ Récupère ET fusionne les modifications du dépôt distant dans la branche locale. Git est local, GitHub est la version en ligne pour ne pas perdre son code et le partager facilement.</span>', 'info');
            state._ghEditPending = false;
            renderEditor(); renderExplorer();
            if (state.tutorial.active && state.tutorial.step === 9) advanceTutorial();
        } else {
            addLine('Déjà à jour.', 'ok');
        }
    }

    function cmdRemote(parts) {
        if (parts[2] === 'add' && parts[3] === 'origin' && parts[4]) {
            state.git.remotes.origin = parts[4];
            addLine(`Remote origin ajouté -> ${parts[4]}`, 'ok');
            addLine('<span class="t-line-explain">→ Ajoute un dépôt distant nommé "origin" pour envoyer/recevoir du code.</span>', 'info');
            if (state.tutorial.active && state.tutorial.step === 5) advanceTutorial();
        } else if (!parts[2] || parts[2] === '-v') {
            const entries = Object.entries(state.git.remotes);
            if (!entries.length) addLine('Aucun remote.', 'info');
            else entries.forEach(([k, v]) => addLine(`${k}\t${v} (fetch)\n${k}\t${v} (push)`, 'info'));
        } else { addLine('Syntaxe: git remote add origin [url]', 'err'); }
    }

    function cmdStash(parts) {
        if (parts[2] === 'pop') { addLine('Stash restauré.', 'ok'); addLine('<span class="t-line-explain">→ Applique et supprime le dernier stash enregistré.</span>', 'info'); }
        else if (parts[2] === 'list') { addLine('stash@{0}: WIP on ' + state.git.branch, 'info'); addLine('<span class="t-line-explain">→ Liste les stashs enregistrés.</span>', 'info'); }
        else { addLine('Changements mis en stash.', 'ok'); addLine('<span class="t-line-explain">→ Met de côté les modifications non commitées pour revenir à un état propre.</span>', 'info'); }
    }

    function cmdReset(parts) {
        const mode = parts[2]; const target = parts[3];
        if (mode === '--soft' && target && target.startsWith('HEAD~')) {
            const n = parseInt(target.split('~')[1]);
            if (n > state.git.commits.length) { addLine('Pas assez de commits.', 'err'); return; }
            state.git.commits.splice(state.git.commits.length - n, n); state.git.headIdx = state.git.commits.length - 1;
            addLine(`HEAD réinitialisé (soft). ${n} commit(s) retiré(s) de l\'historique mais le code reste indexé.`, 'ok');
            addLine('<span class="t-line-explain">→ Recule HEAD mais garde les modifications dans la staging area.</span>', 'info');
            if (state.tutorial.active && state.tutorial.step === 20) advanceTutorial();
        } else if (mode === '--hard' && target && target.startsWith('HEAD~')) {
            const n = parseInt(target.split('~')[1]);
            if (n > state.git.commits.length) { addLine('Pas assez de commits.', 'err'); return; }
            state.git.commits.splice(state.git.commits.length - n, n); state.git.headIdx = state.git.commits.length - 1;
            addLine(`HEAD réinitialisé (hard). ${n} commit(s) supprimé(s) définitivement avec le code.`, 'err');
            addLine('<span class="t-line-explain">→ Recule HEAD et SUPPRIME les modifications du répertoire de travail. Attention, c\'est irréversible.</span>', 'info');
            if (state.tutorial.active && state.tutorial.step === 21) advanceTutorial();
        } else { addLine('Syntaxe: git reset --soft HEAD~1 ou git reset --hard HEAD~1', 'err'); }
        renderExplorer(); drawGraph();
    }

    function cmdRevert(parts) {
        const hash = parts[2]; if (!hash) { addLine('revert: hash manquant.', 'err'); return; }
        const orig = state.git.commits.find(c => c.hash === hash);
        if (!orig) { addLine('Commit introuvable.', 'err'); return; }
        const newHash = genHash();
        state.git.commits.push({ hash: newHash, msg: `Revert "${orig.msg}"`, branch: state.git.branch, parents: [state.git.commits[state.git.headIdx].hash], isMerge: false, time: now(), files: { ...state.git.commits[state.git.headIdx].files } });
        state.git.headIdx = state.git.commits.length - 1;
        addLine(`Commit de revert créé : ${newHash}`, 'ok');
        addLine('<span class="t-line-explain">→ Crée un nouveau commit qui annule les modifications d\'un commit précédent. Utile pour annuler un merge sans perdre l\'historique.</span>', 'info');
        if (state.tutorial.active && state.tutorial.step === 20) advanceTutorial();
        drawGraph();
    }

    function cmdReflog() {
        state.git.commits.forEach((c, i) => addLine(`${c.hash} HEAD@{${i}}: commit: ${esc(c.msg)}`, 'info'));
        addLine('<span class="t-line-explain">→ Affiche l\'historique complet de tous les mouvements de HEAD. Permet de retrouver un commit "perdu" après un reset --hard.</span>', 'info');
    }

    /* ---------------------------------------------------------
       10. TUTORIAL GUIDÉ
       --------------------------------------------------------- */
    const TUTORIAL_STEPS = [
        { title: 'Bienvenue', text: 'Tu as <code>index.html</code> et <code>style.css</code>.<br><strong>Git</strong> = versionnement local (ton PC).<br><strong>GitHub</strong> = version en ligne (sauvegarde, partage).<br><br>Étape 1 : Initialise Git avec <code>git init</code>.' },
        { title: 'Init', text: 'Parfait ! Maintenant, prépare les fichiers avec <code>git add .</code>' },
        { title: 'Add', text: 'Fichiers indexés ! Enregistre-les avec <code>git commit -m "initial commit"</code>' },
        { title: 'Commit 1', text: 'Premier commit réussi. Avant d\'envoyer sur GitHub, il faut lier le local au distant.<br><code>git remote add origin https://github.com/${user}/${repo}.git</code>' },
        { title: 'Remote', text: 'Remote ajouté. Envoie ton code en ligne :<br><code>git push -u origin main</code><br><br>Le <code>-u</code> sert à "tracker" la branche pour les futurs push/pull.' },
        { title: 'Push', text: 'Ton code est sur GitHub !<br><br>Étape suivante : Ouvre <code>index.html</code> dans l\'explorateur à gauche, et ajoute un paragraphe :<br><code>&lt;p&gt;Mon premier texte&lt;/p&gt;</code>' },
        { title: 'Édition', text: 'Tu as modifié le fichier (regarde le badge <span style="color:var(--yellow)">M</span> dans Modifications).<br>Indexe-le : <code>git add .</code>' },
        { title: 'Add 2', text: 'Commit cette modification :<br><code>git commit -m "ajout paragraphe"</code>' },
        { title: 'Commit 2', text: 'Cliquons sur le bouton "Simuler modification GitHub" dans le panneau GitHub (à droite).<br>Cela simule un collaborateur qui modifie le fichier en ligne. Puis fais <code>git pull</code> pour comprendre la différence local/distant.' },
        { title: 'GitHub Edit', text: 'Tu as récupéré la modification distante !<br><br>Créons une branche pour travailler sans casser main :<br><code>git branch junior</code> puis <code>git switch junior</code>' },
        { title: 'Branche', text: 'Tu es sur junior. Crée un fichier vide :<br><code>touch branch.html</code>' },
        { title: 'Touch', text: 'Maintenant, ouvre <code>index.html</code> et ajoute :<br><code>&lt;p&gt;fait depuis la deuxième branch&lt;/p&gt;</code>' },
        { title: 'Edit Junior', text: 'Indexe et commit sur junior :<br><code>git add .</code>' },
        { title: 'Add Junior', text: '<code>git commit -m "modif junior"</code>' },
        { title: 'Commit Junior', text: 'Retourne sur main :<br><code>git switch main</code>' },
        { title: 'Retour Main', text: 'Sur main, ouvre <code>index.html</code> et ajoute un lien tout en bas :<br><code>&lt;a href="#"&gt;Mon lien&lt;/a&gt;</code>' },
        { title: 'Ajout Lien', text: 'Indexe et commit le lien :<br><code>git add .</code>' },
        { title: 'Pre-Merge', text: '<code>git commit -m "ajout lien"</code>' },
        { title: 'Commit Lien', text: 'Fusionnons junior dans main !<br><code>git merge junior</code><br>Regarde le graphe, tu verras les deux branches se rejoindre.' },
        { title: 'Merge', text: 'Faisons un "défusionnement" propre. Trouve le hash du commit de merge avec <code>git log</code>, puis fais <code>git revert [hash]</code> pour annuler le merge sans le supprimer de l\'historique.' },
        { title: 'Revert', text: 'Reculons d\'un commit sans perdre le code (soft) :<br><code>git reset --soft HEAD~1</code>' },
        { title: 'Reset Soft', text: 'Supprimons ce revert définitivement (hard) :<br><code>git reset --hard HEAD~1</code><br><br>Attention : hard supprime le code !' },
        { title: 'Reset Hard', text: 'Refaisons la fusion proprement :<br><code>git merge junior</code>' },
        { title: 'Re-Fusion', text: 'Envoie le résultat final sur GitHub :<br><code>git push</code>' },
        { title: 'Exercices', text: 'Bravo ! <strong>Exercices pour maîtriser toutes les commandes :</strong><br><br>1. Fais <code>git stash</code>, modifie un fichier, puis <code>git stash pop</code><br>2. Utilise <code>git log</code> et <code>git reflog</code><br>3. Crée une branche "test", modifie un fichier, merge-la dans main<br>4. Essaie <code>git diff</code> avant un add<br>5. Utilise <code>git commit --amend</code> pour modifier le dernier message' }
    ];

    function renderTutorial() {
        if (!state.tutorial.active) return;
        const step = TUTORIAL_STEPS[state.tutorial.step];
        if (!step) { dom.guideBody.innerHTML = '<span class="g-step">Terminé !</span><div class="g-hint">Explore librement ou fais les exercices.</div>'; return; }
        let txt = step.text.replace('${user}', state.user).replace('${repo}', state.repo);
        dom.guideBody.innerHTML = `<span class="g-step">Étape ${state.tutorial.step}/24 — ${step.title}</span><div class="g-hint">${txt}</div>`;
    }

    function advanceTutorial() {
        if (!state.tutorial.active) return;
        state.tutorial.step++;
        renderTutorial();
    }

    function checkTutorialEdit() {
        if (!state.tutorial.active) return;
        const content = dom.codeArea.value;
        if (state.tutorial.step === 6 && state.ui.activeFile === 'index.html' && content.includes('<p>')) advanceTutorial();
        if (state.tutorial.step === 12 && state.ui.activeFile === 'index.html' && content.includes('<p>deuxième')) advanceTutorial();
        if (state.tutorial.step === 16 && state.ui.activeFile === 'index.html' && content.includes('<a')) advanceTutorial();
    }

    dom.chkGuide.addEventListener('change', () => {
        state.tutorial.active = dom.chkGuide.checked;
        if (state.tutorial.active) { dom.guidePanel.classList.remove('hidden'); state.tutorial.step = 0; renderTutorial(); }
        else dom.guidePanel.classList.add('hidden');
    });
    dom.btnGuideClose.addEventListener('click', () => { state.tutorial.active = false; dom.chkGuide.checked = false; dom.guidePanel.classList.add('hidden'); });

    /* ---------------------------------------------------------
       11. THEME TOGGLE
       --------------------------------------------------------- */
    dom.btnTheme.addEventListener('click', () => {
        const html = document.documentElement;
        const isDark = html.getAttribute('data-theme') === 'dark';
        html.setAttribute('data-theme', isDark ? 'light' : 'dark');
        dom.iconSun.classList.toggle('hidden', !isDark);
        dom.iconMoon.classList.toggle('hidden', isDark);
    });

    /* ---------------------------------------------------------
       12. MOBILE NAV
       --------------------------------------------------------- */
    $$('.mob-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            $$('.mob-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const panel = btn.dataset.panel;
            state.ui.mobilePanel = panel;
            
            const explorer = $('explorer-panel'), center = $('center-col'), github = $('github-panel');
            const editorP = $('editor-panel'), graphP = $('graph-panel'), termP = $('terminal-panel');
            
            // Reset mobile display
            [explorer, center, github].forEach(el => el.style.display = 'none');
            
            if (panel === 'explorer') { explorer.style.display = 'flex'; }
            else if (panel === 'github') { github.style.display = 'flex'; }
            else if (panel === 'editor') { 
                center.style.display = 'flex'; 
                editorP.style.display = 'flex'; graphP.style.display = 'none'; termP.style.display = 'none';
            }
            else if (panel === 'graph') {
                center.style.display = 'flex'; 
                editorP.style.display = 'none'; graphP.style.display = 'flex'; termP.style.display = 'none';
                setTimeout(drawGraph, 50);
            }
            else if (panel === 'terminal') {
                center.style.display = 'flex'; 
                editorP.style.display = 'none'; graphP.style.display = 'none'; termP.style.display = 'flex';
                dom.termInput.focus();
            }
        });
    });

    function handleMobileResize() {
        const isMobile = window.innerWidth <= 768;
        const explorer = $('explorer-panel'), center = $('center-col'), github = $('github-panel');
        const editorP = $('editor-panel'), graphP = $('graph-panel'), termP = $('terminal-panel');
        const handles = $$('.resize-handle');
        
        if (isMobile) {
            handles.forEach(h => h.style.display = 'none');
            // Trigger initial mobile panel
            $$('.mob-btn').forEach(b => b.classList.remove('active'));
            $(`.mob-btn[data-panel="${state.ui.mobilePanel}"]`)?.classList.add('active');
            $(`.mob-btn[data-panel="${state.ui.mobilePanel}"]`)?.dispatchEvent(new Event('click'));
        } else {
            handles.forEach(h => h.style.display = '');
            [explorer, center, github].forEach(el => el.style.display = '');
            [editorP, graphP, termP].forEach(el => el.style.display = '');
        }
    }
    
    window.addEventListener('resize', handleMobileResize);
    setTimeout(handleMobileResize, 100);

    /* ---------------------------------------------------------
       13. RESIZE HANDLES (DESKTOP)
       --------------------------------------------------------- */
    function initResize(handleId, dir, target1Id, target2Id, prop) {
        const handle = $(handleId); if (!handle) return;
        let startPos, startSize;
        handle.addEventListener('mousedown', e => {
            if (window.innerWidth <= 768) return;
            e.preventDefault();
            const t1 = $(target1Id), t2 = $(target2Id);
            startPos = dir === 'h' ? e.clientX : e.clientY;
            startSize = dir === 'h' ? t1.getBoundingClientRect().width : t1.getBoundingClientRect().height;
            
            const onMove = ev => {
                const delta = (dir === 'h' ? ev.clientX : ev.clientY) - startPos;
                const newSize = Math.max(100, startSize + delta);
                t1.style.flex = '0 0 ' + newSize + 'px';
            };
            const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); handle.classList.remove('active'); };
            handle.classList.add('active');
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });
    }

    initResize('resize-h1', 'h', 'explorer-panel', 'center-col', 'width');
    initResize('resize-h2', 'h', 'center-col', 'github-panel', 'width');
    initResize('resize-v1', 'v', 'editor-panel', 'graph-panel', 'height');
    initResize('resize-v2', 'v', 'graph-panel', 'terminal-panel', 'height');

})();