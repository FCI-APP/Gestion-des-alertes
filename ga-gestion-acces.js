/**
 * Gestion Des Alertes (GA) V1 — Contrôleur de la Feuille 4 (GestionAcces.html)
 * Connecté en direct à Firebase Authentication & Cloud Firestore (gestion-des-alertes-8f5ef)
 * via window.GAAuth, window.GALicenseService et window.GADatabase.
 */
(function () {
    'use strict';

    if (!window.GAAuth || !window.GAAuth.isAdmin()) {
        window.location.replace('FichesAlertes.html');
        return;
    }

    const LS = window.GALicenseService;
    const DB = window.GADatabase;

    const ETAT_LABELS = { NON_CLOTUREE: 'Non clôturée', EN_COURS: 'En cours', CLOTUREE: 'Clôturée' };
    const RISQUE_LABELS = { FAIBLE: 'Faible', MOYEN: 'Moyen', ELEVE: 'Élevé', CRITIQUE: 'Critique' };

    let allLicenses = [];
    let allSnapshots = [];
    let allUserMasks = [];
    let allAuditLogs = [];
    let provisionedList = [];
    let passwordAccountsList = [];
    let newlyCreatedCreds = [];
    let sessionChangedPasswords = [];
    let busyUsernames = new Set();
    let busyPasswordUsers = new Set();
    let pendingModalAction = null;

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function formatDateFr(iso) {
        if (!iso) return 'Par défaut (non modifié)';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso);
        return d.toLocaleString('fr-FR', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    }

    function formatDateOnlyFR(iso) {
        if (!iso) return '';
        const p = String(iso).split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
    }

    function formatSizeKB(bytes) {
        return `${Math.max(1, Math.round((bytes || 0) / 1024))} Ko`;
    }

    let toastTimer = null;
    function showToast(msg) {
        const el = document.getElementById('toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('visible'), 4200);
    }

    function setInlineAlert(id, type, message) {
        const el = document.getElementById(id);
        if (!el) return;
        if (!message) {
            el.className = 'alert-inline';
            el.textContent = '';
            return;
        }
        el.className = `alert-inline show ${type}`;
        el.textContent = message;
    }

    function openConfirmModal(title, htmlMessage, onConfirm) {
        document.getElementById('confirmModalTitle').textContent = title;
        document.getElementById('confirmModalText').innerHTML = htmlMessage;
        pendingModalAction = onConfirm;
        document.getElementById('confirmModal').classList.add('open');
    }

    function closeConfirmModal() {
        document.getElementById('confirmModal').classList.remove('open');
        pendingModalAction = null;
    }

    function isUnlocked() {
        return Boolean(LS && LS.isFirebaseAdminUnlocked());
    }

    function renderSidebarUser() {
        const cur = window.GAAuth.getCurrentUser();
        if (!cur) return;
        const t = document.getElementById('sidebar-account-type');
        const n = document.getElementById('sidebar-user-name');
        const r = document.getElementById('sidebar-user-region');
        if (t) t.textContent = window.GAAuth.getAccountDisplayLabel(cur);
        if (n) n.textContent = cur.username;
        if (r) r.textContent = window.GAAuth.isSiegeUser(cur) ? 'Espace Siège (GA V1)' : `Région ${cur.region}`;
    }

    function updateFirebasePanelUI() {
        const sess = LS.getFirebaseAdminSession();
        const unlocked = isUnlocked();
        const form = document.getElementById('adminUnlockForm');
        const actions = document.getElementById('adminUnlockedActions');
        const badge = document.getElementById('adminEmailBadge');
        const title = document.getElementById('adminPanelTitle');

        form.style.display = unlocked ? 'none' : 'grid';
        actions.style.display = unlocked ? 'flex' : 'none';
        if (unlocked && sess) {
            badge.textContent = `● Connecté : ${sess.email}`;
            title.textContent = 'Session Administrateur Firebase déverrouillée (gestion-des-alertes-8f5ef)';
        } else {
            title.textContent = 'Déverrouillage Administrateur Firebase (gestion-des-alertes-8f5ef)';
        }

        [
            'btnInitMissing', 'btnActivateAll', 'btnDeactivateAll',
            'btnUnmaskUser', 'btnTriggerRestoreFile',
            'btnCreateSnapshot', 'btnViderBddAdmin',
            'btnProvisionMissing'
        ].forEach(id => {
            const b = document.getElementById(id);
            if (b) b.disabled = !unlocked;
        });
    }

    // =========================================================================
    // ONGLET 1 : LICENCES & ACCÈS (40 COMPTES COLLABORATEURS FIRESTORE)
    // =========================================================================
    function populateLicAffectationFilter() {
        const sel = document.getElementById('filterLicAffectation');
        const current = sel.value || 'ALL';
        const accounts = LS.getManagedAccounts();
        const unique = [...new Set(accounts.map(a => a.affectation))];
        sel.innerHTML = `<option value="ALL">Toutes les affectations (${accounts.length})</option>` +
            unique.map(aff => {
                const cnt = accounts.filter(a => a.affectation === aff).length;
                return `<option value="${esc(aff)}">${esc(aff)} (${cnt})</option>`;
            }).join('');
        if (unique.includes(current)) sel.value = current;
    }

    function renderLicencesTable() {
        const list = allLicenses.length ? allLicenses : LS.getManagedAccounts().map(a => ({ ...a, active: false, updatedAt: null }));
        const activeCount = list.filter(a => a.active).length;
        const inactiveCount = list.length - activeCount;
        const siegeCount = list.filter(a => a.region === 'SIEGE').length;

        document.getElementById('kpiTotal').textContent = String(list.length);
        document.getElementById('kpiActifs').textContent = String(activeCount);
        document.getElementById('kpiDesactives').textContent = String(inactiveCount);
        document.getElementById('kpiRepartition').textContent = `${siegeCount} / ${list.length - siegeCount}`;

        const search = document.getElementById('searchLicInput').value.trim().toLowerCase();
        const aff = document.getElementById('filterLicAffectation').value;
        const st = document.getElementById('filterLicState').value;
        const unlocked = isUnlocked();

        const filtered = list.filter(item => {
            if (aff !== 'ALL' && item.affectation !== aff) return false;
            if (st === 'ACTIF' && !item.active) return false;
            if (st === 'DESACTIVE' && item.active) return false;
            if (search) {
                const hay = `${item.num} ${item.username} ${item.fonction} ${item.affectation} ${item.region}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        document.getElementById('licCountInfo').textContent =
            `Affichage : ${filtered.length} / ${list.length} comptes collaborateurs (${activeCount} actif(s), ${inactiveCount} désactivé(s))`;

        const tbody = document.getElementById('accessTableBody');
        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;font-weight:700;">Aucun compte ne correspond aux filtres sélectionnés.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map(item => {
            const isBusy = busyUsernames.has(item.username);
            const statePill = item.active
                ? '<span class="color-pill tone-green">● Actif</span>'
                : '<span class="color-pill tone-red">● Désactivé</span>';
            const affPill = item.region === 'SIEGE'
                ? `<span class="color-pill tone-blue">${esc(item.affectation)}</span>`
                : `<span class="color-pill tone-yellow">${esc(item.affectation)}</span>`;
            const lockTip = !unlocked ? 'Déverrouillez la session Administrateur Firebase en haut de page' : '';

            return `<tr>
                <td class="col-num">${item.num}</td>
                <td><strong>${esc(item.fonction)}</strong></td>
                <td><span class="ident-code">${esc(item.username)}</span></td>
                <td>${affPill}</td>
                <td>
                    ${statePill}
                    <span class="state-meta">${esc(formatDateFr(item.updatedAt))}</span>
                </td>
                <td>
                    <div class="action-btns">
                        <button type="button" class="btn btn-xs btn-activate" data-username="${esc(item.username)}" ${!unlocked || item.active || isBusy ? 'disabled' : ''} title="${esc(lockTip || 'Activer ce compte dans Firestore')}">
                            ${isBusy && !item.active ? 'En cours...' : 'Activer'}
                        </button>
                        <button type="button" class="btn btn-xs btn-deactivate" data-username="${esc(item.username)}" ${!unlocked || !item.active || isBusy ? 'disabled' : ''} title="${esc(lockTip || 'Désactiver ce compte dans Firestore')}">
                            ${isBusy && item.active ? 'En cours...' : 'Désactiver'}
                        </button>
                    </div>
                </td>
            </tr>`;
        }).join('');
    }

    async function loadLicencesTab(showMsg = false) {
        setInlineAlert('licencesAlert', '', '');
        populateLicAffectationFilter();
        if (!isUnlocked()) {
            allLicenses = LS.getManagedAccounts().map(a => ({ ...a, active: false, updatedAt: null }));
            renderLicencesTable();
            setInlineAlert('licencesAlert', 'info', 'Déverrouillez la session Administrateur Firebase en haut de page pour charger et piloter les 40 licences dans Firestore.');
            return;
        }
        try {
            allLicenses = await LS.fetchAllManagedLicenses();
            document.getElementById('licLastSyncInfo').textContent = 'Dernière lecture Firestore : ' + new Date().toLocaleTimeString('fr-FR');
            renderLicencesTable();
            if (showMsg) showToast('Licences actualisées depuis Firebase Firestore.');
        } catch (err) {
            setInlineAlert('licencesAlert', 'error', err.message || 'Erreur lecture Firestore.');
            renderLicencesTable();
        }
    }

    async function handleToggleAccount(username, targetActive) {
        if (!isUnlocked()) return;
        busyUsernames.add(username);
        renderLicencesTable();
        try {
            const res = await LS.setAccountLicense(username, targetActive);
            const idx = allLicenses.findIndex(a => a.username === username);
            if (idx !== -1) {
                allLicenses[idx].active = res.active;
                allLicenses[idx].syncedInFirestore = true;
                allLicenses[idx].updatedAt = res.updatedAt;
                allLicenses[idx].updatedBy = res.updatedBy;
            }
            showToast(targetActive ? `Compte « ${username} » activé dans Firestore.` : `Compte « ${username} » désactivé dans Firestore.`);
        } catch (err) {
            setInlineAlert('licencesAlert', 'error', err.message || 'Échec mise à jour licence.');
        } finally {
            busyUsernames.delete(username);
            renderLicencesTable();
        }
    }

    // =========================================================================
    // ONGLET 2 : SAUVEGARDE & RESTAURATION BDD GA (FIRESTORE)
    // =========================================================================
    function populateBackupUserSelector() {
        const sel = document.getElementById('selectBackupUser');
        const accounts = LS.getAllDirectoryAccounts();
        const current = sel.value;
        sel.innerHTML = accounts.map(a =>
            `<option value="${esc(a.username)}">${a.num}. ${esc(a.username)} — ${esc(a.fonction)} (${esc(a.affectation)})</option>`
        ).join('');
        if (current && accounts.some(a => a.username === current)) sel.value = current;
    }

    function renderUserRecoveryStats() {
        const target = document.getElementById('selectBackupUser').value;
        const rows = DB.extraireDonneesUtilisateur(target);
        const maskEntry = allUserMasks.find(m => String(m.username || '').toLowerCase() === String(target || '').toLowerCase());
        document.getElementById('usTotalAlertes').textContent = String(rows.length);
        document.getElementById('usCloturees').textContent = String(rows.filter(a => a.etatAlerte === 'CLOTUREE').length);
        document.getElementById('usEnCours').textContent = String(rows.filter(a => a.etatAlerte === 'EN_COURS').length);
        document.getElementById('usNonCloturees').textContent = String(rows.filter(a => a.etatAlerte === 'NON_CLOTUREE').length);
        document.getElementById('usSuivis').textContent = String(rows.filter(a => Boolean(a.estSuivi)).length);
        document.getElementById('usHidden').textContent = String(maskEntry ? maskEntry.hiddenCount : 0);
    }

    function renderSnapshotsTable() {
        const unlocked = isUnlocked();
        const tbody = document.getElementById('snapshotsTableBody');
        if (!allSnapshots.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:22px;font-weight:700;">Aucun point de sauvegarde enregistré dans Firestore pour le moment.</td></tr>';
            return;
        }
        tbody.innerHTML = allSnapshots.map(s => `
            <tr>
                <td style="white-space:nowrap; font-weight:700;">${esc(formatDateFr(s.createdAt))}</td>
                <td><strong>${esc(s.motif)}</strong></td>
                <td>
                    <strong>${s.count || 0} alerte(s)</strong>
                    <span class="state-meta">Clôt. ${s.cloturees || 0} · En cours ${s.enCours || 0} · Non clôt. ${s.nonCloturees || 0} · Suivis ${s.suivis || 0}</span>
                </td>
                <td style="white-space:nowrap;">${formatSizeKB(s.sizeBytes)}</td>
                <td>
                    <div class="action-btns">
                        <button type="button" class="btn btn-xs btn-restore-snap" data-snap-id="${esc(s.id)}" ${!unlocked ? 'disabled' : ''}>Restaurer</button>
                        <button type="button" class="btn btn-xs btn-dl-snap" data-snap-id="${esc(s.id)}">Télécharger JSON</button>
                        <button type="button" class="btn btn-xs btn-del-snap" data-snap-id="${esc(s.id)}" ${!unlocked ? 'disabled' : ''}>Supprimer</button>
                    </div>
                </td>
            </tr>`).join('');
    }

    function renderAuditLogsTable() {
        document.getElementById('auditCountPill').textContent = `${allAuditLogs.length} événement(s)`;
        const tbody = document.getElementById('auditLogsTableBody');
        if (!allAuditLogs.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:20px;font-weight:700;">Aucun événement enregistré pour le moment.</td></tr>';
            return;
        }
        tbody.innerHTML = allAuditLogs.slice(0, 80).map(l => `
            <tr>
                <td style="white-space:nowrap; font-weight:700;">${esc(formatDateFr(l.timestamp))}</td>
                <td><span class="color-pill tone-blue">${esc(l.action)}</span></td>
                <td>${esc(l.operator)}</td>
                <td><span class="ident-code">${esc(l.targetUser || l.target || 'GLOBAL')}</span></td>
                <td>${esc(l.details)}</td>
            </tr>`).join('');
    }

    async function loadBackupsTab(showMsg = false) {
        populateBackupUserSelector();
        setInlineAlert('snapshotsAlert', '', '');
        if (!isUnlocked()) {
            renderUserRecoveryStats();
            renderSnapshotsTable();
            renderAuditLogsTable();
            return;
        }
        try {
            await DB.syncFromFirestore(true);
            const [snaps, masks, logs] = await Promise.all([
                DB.listerSnapshotsBackup(),
                DB.listerMasquesUtilisateurs(),
                DB.listerJournalAudit()
            ]);
            allSnapshots = snaps;
            allUserMasks = masks;
            allAuditLogs = logs;
            renderUserRecoveryStats();
            renderSnapshotsTable();
            renderAuditLogsTable();
            if (showMsg) showToast('Sauvegardes, snapshots et journal d\'audit actualisés depuis Firestore.');
        } catch (err) {
            setInlineAlert('snapshotsAlert', 'error', err.message || 'Erreur chargement sauvegardes Firestore.');
        }
    }

    function downloadUserBackupJson() {
        const target = document.getElementById('selectBackupUser').value;
        const rows = DB.extraireDonneesUtilisateur(target);
        const stamp = new Date().toISOString().slice(0, 10);
        const payload = {
            application: 'Gestion Des Alertes (GA) V1',
            exportType: 'SAUVEGARDE_INDIVIDUELLE',
            targetUser: target,
            exportedAt: new Date().toISOString(),
            count: rows.length,
            alerts: rows
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `GA_Sauvegarde_${target.replace(/\s+/g, '_')}_${stamp}.json`;
        a.click();
        URL.revokeObjectURL(url);
        LS.writeAuditEntry('EXPORT_JSON_UTILISATEUR', target, `${rows.length} alerte(s) exportée(s) en JSON.`);
        showToast(`Sauvegarde JSON de « ${target} » téléchargée (${rows.length} alerte(s)).`);
    }

    function downloadUserBackupExcel() {
        const target = document.getElementById('selectBackupUser').value;
        const rows = DB.extraireDonneesUtilisateur(target);
        if (!rows.length) {
            setInlineAlert('backupUserAlert', 'info', `Aucune alerte à exporter en Excel pour « ${target} ».`);
            return;
        }
        const stamp = new Date().toISOString().slice(0, 10);
        const exportData = rows.map(a => ({
            'Date': formatDateOnlyFR(a.dateAlerte),
            'Région': a.regionConcernee || '',
            'Centre': a.centreConcerne || '',
            'Nom contrôleur': a.controleur || a.creePar || '',
            "État de l'alerte": ETAT_LABELS[a.etatAlerte] || a.etatAlerte || '',
            "Objet de l'alerte": a.objet || '',
            'Alerte': a.description || '',
            'Niveau de risque': RISQUE_LABELS[a.niveauRisque] || a.niveauRisque || '',
            'Risque': a.risqueIdentifie || '',
            'Recommandation': a.recommandation || '',
            "Avis du responsable de l'entité contrôlée": (a.avisResponsable || '').trim()
        }));
        if (window.XLSX && window.XLSX.utils) {
            const ws = window.XLSX.utils.json_to_sheet(exportData);
            const wb = window.XLSX.utils.book_new();
            window.XLSX.utils.book_append_sheet(wb, ws, 'Alertes GA');
            window.XLSX.writeFile(wb, `GA_Sauvegarde_${target.replace(/\s+/g, '_')}_${stamp}.xlsx`);
        }
        LS.writeAuditEntry('EXPORT_EXCEL_UTILISATEUR', target, `${rows.length} alerte(s) exportée(s) en Excel.`);
        showToast(`Sauvegarde Excel de « ${target} » générée (${rows.length} alerte(s)).`);
    }

    // =========================================================================
    // ONGLET 3 : PROVISIONNEMENT DES 40 COMPTES FIREBASE AUTH
    // =========================================================================
    function renderProvisionTable() {
        const list = provisionedList.length ? provisionedList : LS.getManagedAccounts().map(a => ({ ...a, provisioned: false }));
        const unlocked = isUnlocked();
        const doneCount = list.filter(a => a.provisioned).length;
        document.getElementById('provisionSummaryText').textContent =
            `${doneCount} / ${list.length} comptes collaborateurs créés dans Firebase Auth (${list.length - doneCount} manquant(s))`;
        document.getElementById('btnExportCredsExcel').style.display = newlyCreatedCreds.length > 0 ? 'inline-flex' : 'none';
        document.getElementById('btnExportCredsCsv').style.display = newlyCreatedCreds.length > 0 ? 'inline-flex' : 'none';

        const tbody = document.getElementById('provisionTableBody');
        tbody.innerHTML = list.map(acc => {
            const badge = acc.provisioned
                ? `<span class="color-pill tone-green">✓ Provisionné</span><span class="state-meta">UID : ${esc(acc.uid || 'OK')}</span>`
                : '<span class="color-pill tone-yellow">À créer dans Firebase Auth</span>';
            const affPill = acc.region === 'SIEGE'
                ? `<span class="color-pill tone-blue">${esc(acc.affectation)}</span>`
                : `<span class="color-pill tone-yellow">${esc(acc.affectation)}</span>`;
            return `<tr>
                <td class="col-num">${acc.num}</td>
                <td><span class="ident-code">${esc(acc.username)}</span><span class="state-meta">${esc(acc.fonction)}</span></td>
                <td style="font-family:monospace;font-size:0.79rem;">${esc(acc.authEmail)}</td>
                <td>${affPill}</td>
                <td>${badge}</td>
                <td>
                    <button type="button" class="btn btn-xs btn-prov-one" data-username="${esc(acc.username)}" ${!unlocked || acc.provisioned ? 'disabled' : ''}>
                        ${acc.provisioned ? 'Déjà créé' : 'Provisionner'}
                    </button>
                </td>
            </tr>`;
        }).join('');
    }

    async function loadProvisionTab(showMsg = false) {
        setInlineAlert('provisionAlert', '', '');
        if (!isUnlocked()) {
            provisionedList = LS.getManagedAccounts().map(a => ({ ...a, provisioned: false }));
            renderProvisionTable();
            return;
        }
        try {
            provisionedList = await LS.fetchProvisionedProfiles();
            renderProvisionTable();
            if (showMsg) showToast('Statut Firebase Auth des 40 comptes vérifié.');
        } catch (err) {
            setInlineAlert('provisionAlert', 'error', err.message || 'Erreur vérification profils.');
            renderProvisionTable();
        }
    }

    function exportCreatedCredentials(format) {
        if (!newlyCreatedCreds.length) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const rows = newlyCreatedCreds.map((c, idx) => ({
            'N°': idx + 1,
            'Identifiant GA': c.username,
            'Fonction': c.fonction,
            'Affectation': c.affectation,
            'E-mail technique GA': c.authEmail,
            'Mot de passe initial confidentiel': c.password,
            'UID Firebase': c.uid || ''
        }));
        if (format === 'xlsx' && window.XLSX && window.XLSX.utils) {
            const ws = window.XLSX.utils.json_to_sheet(rows);
            const wb = window.XLSX.utils.book_new();
            window.XLSX.utils.book_append_sheet(wb, ws, 'Identifiants GA');
            window.XLSX.writeFile(wb, `GA_Identifiants_Confidentiels_${stamp}.xlsx`);
        } else {
            const headers = Object.keys(rows[0]);
            const csv = [headers.join(';')]
                .concat(rows.map(r => headers.map(h => `"${String(r[h]).replace(/"/g, '""')}"`).join(';')))
                .join('\r\n');
            const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `GA_Identifiants_Confidentiels_${stamp}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        }
        showToast('Fiche confidentielle des identifiants GA téléchargée.');
    }

    // =========================================================================
    // ONGLET 4 : GESTION CENTRALISÉE DES MOTS DE PASSE (41 COMPTES FIREBASE AUTH)
    // =========================================================================
    function populatePwdAffectationFilter() {
        const sel = document.getElementById('filterPwdAffectation');
        const current = sel.value || 'ALL';
        const accounts = LS.getAllDirectoryAccounts();
        const unique = [...new Set(accounts.map(a => a.affectation))];
        sel.innerHTML = `<option value="ALL">Toutes les affectations (${accounts.length})</option>` +
            unique.map(aff => {
                const cnt = accounts.filter(a => a.affectation === aff).length;
                return `<option value="${esc(aff)}">${esc(aff)} (${cnt})</option>`;
            }).join('');
        if (unique.includes(current)) sel.value = current;
    }

    function capturePwdDrafts() {
        const drafts = {};
        document.querySelectorAll('#passwordsTableBody tr[data-username]').forEach(tr => {
            const u = tr.dataset.username;
            const oldIn = tr.querySelector('.input-old-pwd');
            const newIn = tr.querySelector('.input-new-pwd');
            if (u && ((oldIn && oldIn.value) || (newIn && newIn.value))) {
                drafts[u] = {
                    oldVal: oldIn ? oldIn.value : '',
                    newVal: newIn ? newIn.value : '',
                    oldType: oldIn ? oldIn.type : 'password',
                    newType: newIn ? newIn.type : 'password'
                };
            }
        });
        return drafts;
    }

    function renderPasswordsTable(preserveInputs = true) {
        const drafts = preserveInputs ? capturePwdDrafts() : {};
        const accounts = passwordAccountsList.length ? passwordAccountsList : LS.getAllDirectoryAccounts();
        const unlocked = isUnlocked();
        const search = document.getElementById('searchPwdInput').value.trim().toLowerCase();
        const aff = document.getElementById('filterPwdAffectation').value;

        const totalChangedEver = accounts.filter(a => Boolean(a.passwordUpdatedAt)).length;
        const summaryEl = document.getElementById('pwdSummaryInfo');
        const exportBtn = document.getElementById('btnExportChangedPwdsExcel');
        if (sessionChangedPasswords.length > 0) {
            summaryEl.textContent = `${sessionChangedPasswords.length} mot(s) de passe modifié(s) dans cette session · ${totalChangedEver} au total`;
            exportBtn.style.display = 'inline-flex';
        } else {
            summaryEl.textContent = totalChangedEver > 0
                ? `${totalChangedEver} compte(s) déjà modifié(s) · Aucun changement dans cette session`
                : 'Aucun changement effectué dans cette session';
            exportBtn.style.display = 'none';
        }

        const filtered = accounts.filter(acc => {
            if (aff !== 'ALL' && acc.affectation !== aff) return false;
            if (search) {
                const hay = `${acc.num} ${acc.username} ${acc.fonction} ${acc.affectation} ${acc.authEmail}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        document.getElementById('pwdTableCountInfo').textContent =
            `Affichage : ${filtered.length} / ${accounts.length} comptes (1 Administrateur + 40 collaborateurs)`;

        const tbody = document.getElementById('passwordsTableBody');
        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;font-weight:700;">Aucun compte ne correspond aux critères de recherche.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map(acc => {
            const isBusy = busyPasswordUsers.has(acc.username);
            const isChanged = Boolean(acc.passwordUpdatedAt);
            const draft = drafts[acc.username] || null;
            const oldType = draft ? draft.oldType : 'password';
            const newType = draft ? draft.newType : 'password';
            const lockTip = !unlocked ? 'Déverrouillez la session Administrateur Firebase en haut de page' : '';

            return `<tr data-username="${esc(acc.username)}">
                <td class="col-num">${acc.num}</td>
                <td>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span class="ident-code">${esc(acc.username)}</span>
                        ${acc.isAdminAccount ? '<span class="color-pill tone-blue">Administrateur</span>' : ''}
                    </div>
                    <div style="font-size:0.79rem;font-weight:700;margin-top:3px;">${esc(acc.fonction)}</div>
                    <span class="state-meta">${esc(acc.affectation)}</span>
                </td>
                <td>
                    <div class="pwd-cell-wrap">
                        <input type="${oldType === 'text' ? 'text' : 'password'}" class="pwd-cell-input input-old-pwd" placeholder="Ancien mot de passe" autocomplete="new-password" value="${draft ? esc(draft.oldVal) : ''}" ${!unlocked || isBusy ? 'disabled' : ''}>
                        <button type="button" class="btn btn-xs btn-toggle-pwd-eye">${oldType === 'text' ? 'Cacher' : 'Voir'}</button>
                    </div>
                </td>
                <td>
                    <div class="pwd-cell-wrap">
                        <input type="${newType === 'text' ? 'text' : 'password'}" class="pwd-cell-input input-new-pwd" placeholder="Nouveau mot de passe" autocomplete="new-password" value="${draft ? esc(draft.newVal) : ''}" ${!unlocked || isBusy ? 'disabled' : ''}>
                        <button type="button" class="btn btn-xs btn-toggle-pwd-eye">${newType === 'text' ? 'Cacher' : 'Voir'}</button>
                        <button type="button" class="btn btn-xs btn-gen-pwd" data-username="${esc(acc.username)}" ${!unlocked || isBusy ? 'disabled' : ''}>Générer</button>
                    </div>
                </td>
                <td>
                    <div class="action-btns">
                        <button type="button" class="btn btn-xs btn-validate-pwd" data-username="${esc(acc.username)}" ${!unlocked || isBusy ? 'disabled' : ''} title="${esc(lockTip || 'Valider le changement dans Firebase Auth')}">
                            ${isBusy ? 'Validation...' : 'Valider'}
                        </button>
                        <span class="color-pill ${isChanged ? 'tone-green' : 'tone-yellow'}">
                            ${isChanged ? '✓ Mot de passe a été changé' : 'Non modifié'}
                        </span>
                    </div>
                    ${isChanged ? `<span class="state-meta">Modifié le ${esc(formatDateFr(acc.passwordUpdatedAt))}</span>` : ''}
                </td>
            </tr>`;
        }).join('');
    }

    async function loadPasswordsTab(showMsg = false) {
        setInlineAlert('passwordsAlert', '', '');
        populatePwdAffectationFilter();
        if (!isUnlocked()) {
            passwordAccountsList = LS.getAllDirectoryAccounts();
            renderPasswordsTable(true);
            return;
        }
        try {
            passwordAccountsList = await LS.fetchPasswordManagementStatus();
            renderPasswordsTable(true);
            if (showMsg) showToast('Statuts des 41 comptes actualisés depuis Firestore.');
        } catch (err) {
            setInlineAlert('passwordsAlert', 'error', err.message || 'Erreur chargement statuts mots de passe.');
            renderPasswordsTable(true);
        }
    }

    async function handleValidatePasswordChange(tr, uname) {
        if (!isUnlocked()) return;
        const oldIn = tr.querySelector('.input-old-pwd');
        const newIn = tr.querySelector('.input-new-pwd');
        const oldPwd = String(oldIn ? oldIn.value : '').trim();
        const newPwd = String(newIn ? newIn.value : '').trim();
        setInlineAlert('passwordsAlert', '', '');

        busyPasswordUsers.add(uname);
        renderPasswordsTable(true);
        try {
            const res = await LS.adminChangeAccountPassword(uname, oldPwd, newPwd);
            const idx = passwordAccountsList.findIndex(a => a.username === uname);
            if (idx !== -1) passwordAccountsList[idx].passwordUpdatedAt = res.updatedAt;
            sessionChangedPasswords = sessionChangedPasswords.filter(x => x.username !== uname);
            sessionChangedPasswords.push({
                username: res.username,
                fonction: res.fonction,
                affectation: res.affectation,
                newPassword: newPwd,
                updatedAt: res.updatedAt
            });
            busyPasswordUsers.delete(uname);
            renderPasswordsTable(false);
            setInlineAlert('passwordsAlert', 'success', `Mot de passe de « ${uname} » mis à jour dans Firebase Authentication. Téléchargez la fiche Excel ci-dessus si besoin.`);
            showToast(`Mot de passe de « ${uname} » modifié dans Firebase Auth.`);
        } catch (err) {
            busyPasswordUsers.delete(uname);
            renderPasswordsTable(true);
            setInlineAlert('passwordsAlert', 'error', err.message || 'Erreur lors du changement de mot de passe.');
        }
    }

    function exportChangedPasswordsExcel() {
        if (!sessionChangedPasswords.length) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const rows = sessionChangedPasswords.map((item, idx) => ({
            'N°': idx + 1,
            'Identifiant GA': item.username,
            'Fonction': item.fonction,
            'Affectation': item.affectation,
            'Nouveau mot de passe (confidentiel)': item.newPassword,
            'Date de modification': formatDateFr(item.updatedAt)
        }));
        if (window.XLSX && window.XLSX.utils) {
            const ws = window.XLSX.utils.json_to_sheet(rows);
            const wb = window.XLSX.utils.book_new();
            window.XLSX.utils.book_append_sheet(wb, ws, 'Mots de passe GA');
            window.XLSX.writeFile(wb, `GA_Mots_De_Passe_Modifies_${stamp}.xlsx`);
        }
        showToast(`Export Excel généré (${rows.length} mot(s) de passe modifié(s)).`);
    }

    async function loadAllTabs(showMsg = false) {
        renderSidebarUser();
        updateFirebasePanelUI();
        await loadLicencesTab(showMsg);
        await loadBackupsTab(false);
        await loadProvisionTab(false);
        await loadPasswordsTab(false);
    }

    // =========================================================================
    // ÉVÉNEMENTS
    // =========================================================================
    const savedEmail = LS.getSavedFirebaseAdminEmail();
    if (savedEmail) document.getElementById('gaAdminEmail').value = savedEmail;

    document.getElementById('btn-mobile-menu').addEventListener('click', () => {
        document.getElementById('app-sidebar').classList.toggle('open');
    });
    document.getElementById('btn-refresh-page').addEventListener('click', () => window.location.reload());
    document.getElementById('btn-refresh-data').addEventListener('click', () => loadAllTabs(true));
    document.getElementById('btn-logout').addEventListener('click', () => window.GAAuth.logout());

    document.getElementById('btnToggleAdminPass').addEventListener('click', () => {
        const inp = document.getElementById('gaAdminPass');
        const btn = document.getElementById('btnToggleAdminPass');
        inp.type = inp.type === 'password' ? 'text' : 'password';
        btn.textContent = inp.type === 'text' ? 'Cacher' : 'Voir';
    });

    document.getElementById('adminUnlockForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        setInlineAlert('adminAuthAlert', '', '');
        const btn = document.getElementById('btnUnlockAdmin');
        const email = document.getElementById('gaAdminEmail').value.trim();
        const pass = document.getElementById('gaAdminPass').value;
        btn.disabled = true;
        btn.textContent = 'Connexion Firebase...';
        try {
            await LS.signInFirebaseAdmin(email, pass);
            document.getElementById('gaAdminPass').value = '';
            await loadAllTabs(false);
            showToast('Session Administrateur Firebase déverrouillée.');
        } catch (err) {
            setInlineAlert('adminAuthAlert', 'error', err.message || 'Échec authentification Firebase.');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Déverrouiller la gestion';
        }
    });

    document.getElementById('btnLockAdmin').addEventListener('click', () => {
        LS.clearFirebaseAdminSession();
        updateFirebasePanelUI();
        renderLicencesTable();
        renderSnapshotsTable();
        renderProvisionTable();
        renderPasswordsTable(true);
        showToast('Session Administrateur Firebase verrouillée.');
    });

    // Onglets
    document.querySelectorAll('.admin-tabs-bar [data-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.dataset.tab;
            document.querySelectorAll('.admin-tabs-bar [data-tab]').forEach(b => b.classList.toggle('is-active-tab', b.dataset.tab === target));
            document.querySelectorAll('.admin-tab-panel').forEach(p => p.classList.toggle('active', p.id === target));
        });
    });

    // Onglet 1
    document.getElementById('searchLicInput').addEventListener('input', renderLicencesTable);
    document.getElementById('filterLicAffectation').addEventListener('change', renderLicencesTable);
    document.getElementById('filterLicState').addEventListener('change', renderLicencesTable);
    document.getElementById('btnResetLicFilters').addEventListener('click', () => {
        document.getElementById('searchLicInput').value = '';
        document.getElementById('filterLicAffectation').value = 'ALL';
        document.getElementById('filterLicState').value = 'ALL';
        renderLicencesTable();
    });
    document.getElementById('accessTableBody').addEventListener('click', (e) => {
        const a = e.target.closest('.btn-activate');
        if (a && !a.disabled) { handleToggleAccount(a.dataset.username, true); return; }
        const d = e.target.closest('.btn-deactivate');
        if (d && !d.disabled) handleToggleAccount(d.dataset.username, false);
    });
    document.getElementById('btnInitMissing').addEventListener('click', async () => {
        const btn = document.getElementById('btnInitMissing');
        btn.disabled = true;
        try {
            const res = await LS.initializeMissingLicenses();
            await loadLicencesTab(false);
            showToast(res.initialized > 0 ? `${res.initialized} licence(s) initialisée(s) dans Firestore.` : 'Les 40 licences existent déjà dans Firestore.');
        } catch (err) {
            setInlineAlert('licencesAlert', 'error', err.message || 'Erreur initialisation.');
        } finally {
            btn.disabled = !isUnlocked();
        }
    });
    document.getElementById('btnActivateAll').addEventListener('click', () => {
        openConfirmModal('Activer les 40 comptes', 'Confirmez-vous l\'<strong>activation des 40 comptes collaborateurs</strong> dans Firebase Firestore ?', async () => {
            try {
                await LS.setAllManagedLicenses(true);
                await loadLicencesTab(false);
                showToast('Les 40 comptes collaborateurs ont été activés.');
            } catch (err) { setInlineAlert('licencesAlert', 'error', err.message); }
        });
    });
    document.getElementById('btnDeactivateAll').addEventListener('click', () => {
        openConfirmModal('Désactiver les 40 comptes', 'Confirmez-vous la <strong>désactivation des 40 comptes collaborateurs</strong> ? Le compte <code>admin-siege</code> reste actif.', async () => {
            try {
                await LS.setAllManagedLicenses(false);
                await loadLicencesTab(false);
                showToast('Les 40 comptes collaborateurs ont été désactivés.');
            } catch (err) { setInlineAlert('licencesAlert', 'error', err.message); }
        });
    });

    // Onglet 2
    document.getElementById('selectBackupUser').addEventListener('change', () => {
        setInlineAlert('backupUserAlert', '', '');
        renderUserRecoveryStats();
    });
    document.getElementById('btnDownloadUserJson').addEventListener('click', downloadUserBackupJson);
    document.getElementById('btnDownloadUserExcel').addEventListener('click', downloadUserBackupExcel);
    document.getElementById('btnUnmaskUser').addEventListener('click', async () => {
        const target = document.getElementById('selectBackupUser').value;
        try {
            const res = await DB.restaurerMasquesUtilisateur(target);
            await loadBackupsTab(false);
            setInlineAlert('backupUserAlert', 'success', `Données masquées restaurées pour « ${target} » (${res.cleared} masque(s) levé(s)).`);
            showToast(`Masques réinitialisés pour « ${target} ».`);
        } catch (err) { setInlineAlert('backupUserAlert', 'error', err.message); }
    });
    document.getElementById('btnTriggerRestoreFile').addEventListener('click', () => document.getElementById('inputRestoreUserJson').click());
    document.getElementById('inputRestoreUserJson').addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const target = document.getElementById('selectBackupUser').value;
        const reader = new FileReader();
        reader.onload = async () => {
            try {
                const parsed = JSON.parse(String(reader.result || '{}'));
                const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.alerts) ? parsed.alerts : null);
                if (!list) throw new Error('Format JSON non reconnu (champ alerts attendu).');
                const res = await DB.restaurerDonneesUtilisateurJson(target, list);
                await loadBackupsTab(false);
                setInlineAlert('backupUserAlert', 'success', `${res.restored} alerte(s) restaurée(s) dans Firestore sans écraser les autres comptes.`);
                showToast(`Restauration JSON réussie (${res.restored} alerte(s)).`);
            } catch (err) { setInlineAlert('backupUserAlert', 'error', err.message || 'Fichier JSON invalide.'); }
        };
        reader.readAsText(file, 'utf-8');
    });
    document.getElementById('btnCreateSnapshot').addEventListener('click', async () => {
        const inp = document.getElementById('inputSnapshotMotif');
        try {
            const snap = await DB.creerSnapshotBackup(inp.value, false);
            inp.value = '';
            await loadBackupsTab(false);
            setInlineAlert('snapshotsAlert', 'success', `Point de sauvegarde créé dans Firestore : « ${snap.motif} » (${snap.count} alerte(s)).`);
            showToast('Point de sauvegarde Firestore créé.');
        } catch (err) { setInlineAlert('snapshotsAlert', 'error', err.message); }
    });
    document.getElementById('btnReloadBackups').addEventListener('click', () => loadBackupsTab(true));
    document.getElementById('btnViderBddAdmin').addEventListener('click', () => {
        openConfirmModal('Vider la BDD GA (Firestore)', 'Un <strong>snapshot automatique</strong> sera d\'abord créé dans Firestore, puis toutes les alertes et masques de test seront vidés pour livrer une base vierge. Continuer ?', async () => {
            try {
                const autoSnap = await DB.viderBaseDonneesAdmin();
                await loadBackupsTab(false);
                setInlineAlert('snapshotsAlert', 'success', `BDD Firestore vidée (${autoSnap.count} alerte(s) conservées dans le snapshot de sécurité).`);
                showToast('BDD GA vidée avec snapshot de secours.');
            } catch (err) { setInlineAlert('snapshotsAlert', 'error', err.message); }
        });
    });
    document.getElementById('snapshotsTableBody').addEventListener('click', (e) => {
        const rBtn = e.target.closest('.btn-restore-snap');
        if (rBtn && !rBtn.disabled) {
            const snap = allSnapshots.find(s => s.id === rBtn.dataset.snapId);
            if (!snap) return;
            openConfirmModal('Restaurer ce snapshot', `Restaurer <strong>« ${esc(snap.motif)} »</strong> (${snap.count} alerte(s)) dans Cloud Firestore ?`, async () => {
                try {
                    const res = await DB.restaurerSnapshotBackup(snap.id);
                    await loadBackupsTab(false);
                    setInlineAlert('snapshotsAlert', 'success', `Snapshot « ${res.motif} » restauré (${res.count} alerte(s)).`);
                    showToast('Snapshot restauré dans Firestore.');
                } catch (err) { setInlineAlert('snapshotsAlert', 'error', err.message); }
            });
            return;
        }
        const dlBtn = e.target.closest('.btn-dl-snap');
        if (dlBtn) {
            const snap = allSnapshots.find(s => s.id === dlBtn.dataset.snapId);
            if (!snap) return;
            const alerts = snap.alertsPayload ? JSON.parse(snap.alertsPayload) : [];
            const blob = new Blob([JSON.stringify({ ...snap, alerts }, null, 2)], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `GA_Snapshot_${(snap.createdAt || '').slice(0, 10)}_${snap.id}.json`;
            a.click();
            URL.revokeObjectURL(url);
            return;
        }
        const delBtn = e.target.closest('.btn-del-snap');
        if (delBtn && !delBtn.disabled) {
            const snap = allSnapshots.find(s => s.id === delBtn.dataset.snapId);
            if (!snap) return;
            openConfirmModal('Supprimer ce snapshot', `Supprimer définitivement le snapshot <strong>« ${esc(snap.motif)} »</strong> de Firestore ?`, async () => {
                try {
                    await DB.supprimerSnapshotBackup(snap.id);
                    await loadBackupsTab(false);
                    showToast('Snapshot supprimé.');
                } catch (err) { setInlineAlert('snapshotsAlert', 'error', err.message); }
            });
        }
    });

    // Onglet 3
    document.getElementById('btnReloadProvision').addEventListener('click', () => loadProvisionTab(true));
    document.getElementById('btnProvisionMissing').addEventListener('click', () => {
        openConfirmModal('Provisionner les comptes manquants', 'Créer tous les comptes collaborateurs GA manquants dans <strong>Firebase Authentication (gestion-des-alertes-8f5ef)</strong> et leurs profils <code>utilisateurs/{uid}</code> dans Firestore ?', async () => {
            const btn = document.getElementById('btnProvisionMissing');
            btn.disabled = true;
            try {
                const res = await LS.provisionAllMissingAccounts((done, total, uname) => {
                    document.getElementById('provisionSummaryText').textContent = `Création en cours : ${done} / ${total} (${uname})...`;
                });
                if (res.created.length > 0) {
                    newlyCreatedCreds = newlyCreatedCreds.concat(res.created);
                    setInlineAlert('provisionAlert', 'success', `${res.created.length} compte(s) créé(s) dans Firebase Auth. Téléchargez immédiatement la fiche confidentielle ci-dessus !`);
                } else {
                    setInlineAlert('provisionAlert', 'info', 'Tous les comptes existaient déjà dans Firebase Auth.');
                }
                await loadProvisionTab(false);
                await loadLicencesTab(false);
            } catch (err) {
                setInlineAlert('provisionAlert', 'error', err.message || 'Erreur provisionnement.');
            } finally {
                btn.disabled = !isUnlocked();
            }
        });
    });
    document.getElementById('provisionTableBody').addEventListener('click', async (e) => {
        const btn = e.target.closest('.btn-prov-one');
        if (!btn || btn.disabled) return;
        const uname = btn.dataset.username;
        btn.disabled = true;
        btn.textContent = 'Création...';
        try {
            const res = await LS.provisionSingleAccount(uname);
            if (res.status === 'CREATED') {
                newlyCreatedCreds.push(res);
                setInlineAlert('provisionAlert', 'success', `Compte « ${uname} » créé dans Firebase Auth. Téléchargez la fiche confidentielle ci-dessus.`);
                showToast(`Compte « ${uname} » provisionné dans Firebase Auth.`);
            } else {
                showToast(`Compte « ${uname} » déjà existant dans Firebase Auth.`);
            }
            await loadProvisionTab(false);
            await loadLicencesTab(false);
        } catch (err) {
            setInlineAlert('provisionAlert', 'error', err.message || 'Erreur création compte.');
            btn.disabled = false;
            btn.textContent = 'Provisionner';
        }
    });
    document.getElementById('btnExportCredsExcel').addEventListener('click', () => exportCreatedCredentials('xlsx'));
    document.getElementById('btnExportCredsCsv').addEventListener('click', () => exportCreatedCredentials('csv'));

    // Onglet 4
    document.getElementById('searchPwdInput').addEventListener('input', () => renderPasswordsTable(true));
    document.getElementById('filterPwdAffectation').addEventListener('change', () => renderPasswordsTable(true));
    document.getElementById('btnResetPwdFilters').addEventListener('click', () => {
        document.getElementById('searchPwdInput').value = '';
        document.getElementById('filterPwdAffectation').value = 'ALL';
        renderPasswordsTable(true);
    });
    document.getElementById('btnReloadPasswords').addEventListener('click', () => loadPasswordsTab(true));
    document.getElementById('btnExportChangedPwdsExcel').addEventListener('click', exportChangedPasswordsExcel);
    document.getElementById('passwordsTableBody').addEventListener('click', (e) => {
        const eyeBtn = e.target.closest('.btn-toggle-pwd-eye');
        if (eyeBtn) {
            const wrap = eyeBtn.closest('.pwd-cell-wrap');
            const input = wrap ? wrap.querySelector('input') : null;
            if (input) {
                input.type = input.type === 'password' ? 'text' : 'password';
                eyeBtn.textContent = input.type === 'text' ? 'Cacher' : 'Voir';
            }
            return;
        }
        const genBtn = e.target.closest('.btn-gen-pwd');
        if (genBtn && !genBtn.disabled) {
            const wrap = genBtn.closest('.pwd-cell-wrap');
            const input = wrap ? wrap.querySelector('.input-new-pwd') : null;
            const toggleBtn = wrap ? wrap.querySelector('.btn-toggle-pwd-eye') : null;
            if (input) {
                input.value = LS.generateStrongPassword(genBtn.dataset.username);
                input.type = 'text';
                if (toggleBtn) toggleBtn.textContent = 'Cacher';
                input.focus();
                input.select();
            }
            return;
        }
        const valBtn = e.target.closest('.btn-validate-pwd');
        if (valBtn && !valBtn.disabled) {
            const tr = valBtn.closest('tr[data-username]');
            if (tr) handleValidatePasswordChange(tr, valBtn.dataset.username);
        }
    });

    // Modale
    document.getElementById('btnCancelModal').addEventListener('click', closeConfirmModal);
    document.getElementById('confirmModal').addEventListener('click', (e) => {
        if (e.target.id === 'confirmModal') closeConfirmModal();
    });
    document.getElementById('btnConfirmModal').addEventListener('click', () => {
        const fn = pendingModalAction;
        closeConfirmModal();
        if (typeof fn === 'function') fn();
    });

    // Sous-onglets permanents sous « 3. Analyse et pilotage »
    const sideNavCentre = document.getElementById('side-nav-centre');
    const sideNavRegion = document.getElementById('side-nav-region');
    const sideNavNational = document.getElementById('side-nav-national');
    if (sideNavCentre) sideNavCentre.addEventListener('click', () => { window.location.href = 'AnalysePilotage.html#centre'; });
    if (sideNavRegion) sideNavRegion.addEventListener('click', () => { window.location.href = 'AnalysePilotage.html#region'; });
    if (sideNavNational) sideNavNational.addEventListener('click', () => { window.location.href = 'AnalysePilotage.html#national'; });

    loadAllTabs(false);
})();
