/* ==================== AUTENTICAÇÃO, NÍVEIS DE ACESSO E NOTIFICAÇÕES (v8_16_27) ==================== */
    const SESSION_KEY = 'turnos_ep_session_v1';
    const APP_LINK_VERSION_KEY = 'turnos_ep_link_version_v1';
    const CURRENT_APP_LINK_SIGNATURE = `${window.location.origin}${window.location.pathname}|${document.title || 'v8.16.27'}`;
    let currentUser = null; // { id, email, level, isGuest, hostElementId, preferredElementId }
    let swapVisibilityMode = 'approved'; // 'approved' | 'all_with_pending'
    let pendingFirstLoginTarget = null; // { type: 'element' | 'guest', id: number }
    let lastNotifCount = 0;
    let lastAcceptedResponsesSignature = '';

    function isAdmin() {
      return Boolean(currentUser && Number(currentUser.level) === 1);
    }

    function isGuest() {
      return Boolean(currentUser && Number(currentUser.level) === 3);
    }

    function canCreateCustomShifts() {
      // Níveis 1 e 2 podem criar turnos personalizados; Nível 3 não pode
      return !isGuest();
    }

    function getGuestById(id) {
      return (appState.guests || []).find((g) => Number(g.id) === Number(id)) || null;
    }

    function getCurrentUserId() {
      if (!currentUser || isGuest()) return null;
      return Number(currentUser.id);
    }

    function userHasOwnSchedule(uid = getCurrentUserId()) {
      if (!uid) return false;
      return appState.schedules.some((s) => Number(s.elementId) === Number(uid));
    }

    function canUserAutoSyncToDrive() {
      if (!currentUser || isGuest()) return false;
      if (isAdmin()) return true;
      return userHasOwnSchedule(getCurrentUserId());
    }

    function getUserNotePrefix() {
      if (isGuest() && currentUser.id) return `g${currentUser.id}|`;
      const uid = getCurrentUserId();
      return uid !== null && uid > 0 ? `u${uid}|` : '';
    }

    function getUserPrefKey() {
      if (isGuest() && currentUser.id) return `g_${currentUser.id}`;
      const uid = getCurrentUserId();
      return uid !== null && uid > 0 ? String(uid) : '0';
    }

    function getCurrentUserPrefs() {
      if (!appState.userPrefs || typeof appState.userPrefs !== 'object') {
        appState.userPrefs = {};
      }
      const key = getUserPrefKey();
      if (!appState.userPrefs[key]) {
        appState.userPrefs[key] = {
          appBgColor: '#ffffff',
          t1Minus1: false,
          shifts: JSON.parse(JSON.stringify(DEFAULT_SHIFTS))
        };
      }
      const prefs = appState.userPrefs[key];
      if (prefs.t1Minus1 === undefined) {
        prefs.t1Minus1 = false;
      }
      if (!Array.isArray(prefs.hiddenNotifKeys)) {
        prefs.hiddenNotifKeys = [];
      }
      if (!prefs.shifts || typeof prefs.shifts !== 'object') {
        prefs.shifts = JSON.parse(JSON.stringify(DEFAULT_SHIFTS));
      }
      // Garante que os turnos base existem sempre com Nome e Horário originais bloqueados
      CORE_SHIFT_KEYS.forEach((k) => {
        const def = DEFAULT_SHIFTS[k];
        const cur = prefs.shifts[k] || {};
        prefs.shifts[k] = {
          code: cur.code || def.code,
          label: def.label,
          hours: def.hours,
          bg: cur.bg || def.bg,
          text: cur.text || def.text
        };
      });
      return prefs;
    }

    function getUserShifts() {
      return getCurrentUserPrefs().shifts;
    }

    function getUserAppBgColor() {
      return getCurrentUserPrefs().appBgColor || '#ffffff';
    }

    function getUserT1Minus1() {
      return Boolean(getCurrentUserPrefs().t1Minus1);
    }

    function isSwapRuleVisibleInCalendar(rule) {
      if (!rule) return false;
      const status = rule.status || 'approved';
      if (status === 'rejected') return false;
      if (status === 'approved') return true;
      if (swapVisibilityMode === 'all_with_pending') {
        if (isAdmin()) return true;
        const uid = getCurrentUserId();
        if (!uid) return false;
        const participants = getSwapParticipants(rule);
        return participants.includes(uid);
      }
      return false;
    }

    function isSwapRulePending(rule) {
      return Boolean(rule && rule.status === 'pending');
    }

    function getSwapParticipants(rule) {
      if (!rule) return [];
      if (rule.category === 'certas') {
        return [Number(rule.elA), Number(rule.elB), Number(rule.elC)].filter((n) => !Number.isNaN(n) && n > 0);
      }
      const ids = new Set();
      if (Number(rule.el1) > 0) ids.add(Number(rule.el1));
      if (Number(rule.el2) > 0) ids.add(Number(rule.el2));
      if (rule.status === 'pending' && Array.isArray(rule.targetIds)) {
        rule.targetIds.forEach((tid) => {
          if (Number(tid) > 0) ids.add(Number(tid));
        });
      }
      return Array.from(ids);
    }

    /* ==================== REGRAS DE ELIMINAÇÃO / ANULAÇÃO DE TROCAS ==================== */

    function hasAnyAcceptedResponseInSwap(rule) {
      if (!rule) return false;
      if (rule.status === 'approved') return true;
      if (rule.category === 'certas') {
        const hasAccList = Array.isArray(rule.certasAcceptances) && rule.certasAcceptances.length > 0;
        const requesterId = Number(rule.requestedBy || 0);
        const otherApproved = rule.approvals && typeof rule.approvals === 'object'
          ? Object.keys(rule.approvals).some((k) => Number(k) !== requesterId && rule.approvals[k] === true)
          : false;
        return hasAccList || otherApproved;
      }
      const hasAcceptedArr = Array.isArray(rule.acceptedBy) && rule.acceptedBy.length > 0;
      const requesterId = Number(rule.requestedBy || rule.el1 || 0);
      const otherApproved = rule.approvals && typeof rule.approvals === 'object'
        ? Object.keys(rule.approvals).some((k) => Number(k) !== requesterId && rule.approvals[k] === true)
        : false;
      return hasAcceptedArr || otherApproved;
    }

    function canDeleteSwapDirectlyWithoutConsent(rule, actingUid) {
      if (!rule) return true;
      if (getCancellationPendingTargets(rule, actingUid).length === 0) {
        return true;
      }
      if (!hasAnyAcceptedResponseInSwap(rule)) {
        return true;
      }
      const requesterId = Number(rule.requestedBy || (rule.category === 'normal' ? rule.el1 : 0) || 0);
      if (rule.status === 'pending' && Number(actingUid) === requesterId) {
        const hasAnyAcc = Array.isArray(rule.acceptedBy) && rule.acceptedBy.length > 0;
        const hasCertasAcc = Array.isArray(rule.certasAcceptances) && rule.certasAcceptances.length > 0;
        const otherApprovals = rule.approvals && typeof rule.approvals === 'object'
          ? Object.entries(rule.approvals).some(([k, v]) => Number(k) !== requesterId && v === true)
          : false;
        if (!hasAnyAcc && !hasCertasAcc && !otherApprovals) {
          return true;
        }
      }
      return false;
    }

    function getAllSwapParticipantsWithEmail(rule, excludeUid = 0) {
      if (!rule) return [];
      const rawIds = rule.category === 'certas'
        ? [Number(rule.elA), Number(rule.elB), Number(rule.elC)]
        : [
            Number(rule.el1),
            Number(rule.el2),
            ...(Array.isArray(rule.targetIds) ? rule.targetIds.map(Number) : []),
            ...(Array.isArray(rule.acceptedBy) ? rule.acceptedBy.map((a) => Number(a && a.elementId)) : [])
          ];
      const unique = Array.from(new Set(rawIds.filter((id) => !Number.isNaN(id) && id > 0 && id !== Number(excludeUid))));
      return unique.filter((id) => elementHasEmail(id));
    }

    function executeAdminSwapDeletionWithPrompt(rule, onAfterComplete = null) {
      if (!rule || !isAdmin()) return;
      const ruleId = Number(rule.id);
      const adminUid = Number(getCurrentUserId() || 0);
      const targetsWithEmail = getAllSwapParticipantsWithEmail(rule, adminUid);

      const performSilentOfficialDelete = () => {
        if (typeof window.recordDeletedEntity === 'function') {
          window.recordDeletedEntity('swap', ruleId);
        }
        appState.swapRules = (appState.swapRules || []).filter((r) => Number(r.id) !== ruleId);
        saveState();
        if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
        updateNotificationsBadge(false);
        if (typeof renderActiveView === 'function') renderActiveView();
        if (typeof onAfterComplete === 'function') onAfterComplete('deleted');
        showToast('Troca apagada oficialmente para todos e escala revertida (sem aviso).');
      };

      if (targetsWithEmail.length === 0) {
        openConfirmDialog(
          'Apagar Troca e Reverter Escala (Admin)',
          'Nenhum dos elementos envolvidos tem email registado. A troca será apagada oficialmente para todos e a escala revertida. Continuar?',
          performSilentOfficialDelete
        );
        return;
      }

      const namesList = targetsWithEmail
        .map((pid) => {
          const el = getElementById(pid);
          return el ? formatElementShortLabel(el) : `Elemento ${pid}`;
        })
        .join(', ');

      openChoiceDialog({
        title: 'Apagar Troca (Administrador Nível 1)',
        text: `Pretende avisar o(s) elemento(s) envolvido(s) (${namesList}) sobre a anulação desta troca?\n\n• Não avisar: apaga oficialmente de imediato para todos e reverte a escala.\n• Sim, avisar: envia notificação e a troca só será apagada e a escala revertida após a aceitação de todos os envolvidos.`,
        buttons: [
          {
            label: 'Cancelar',
            className: 'flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs'
          },
          {
            label: 'Não avisar (Apagar já)',
            className: 'flex-1 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs',
            onClick: () => {
              performSilentOfficialDelete();
              return true;
            }
          },
          {
            label: 'Sim, avisar envolvidos',
            className: 'flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs',
            onClick: () => {
              delete rule.lastCancellationDeclined;
              rule.cancellationRequest = {
                requestedById: adminUid,
                requestedByAdmin: true,
                agreedByIds: adminUid > 0 ? [adminUid] : [],
                pendingForIds: [...targetsWithEmail],
                createdAt: new Date().toISOString()
              };
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              if (typeof dispatchImmediateSwapEmailNotification === 'function') {
                dispatchImmediateSwapEmailNotification(rule, 'cancellation_request', targetsWithEmail);
              }
              updateNotificationsBadge(false);
              if (typeof renderActiveView === 'function') renderActiveView();
              if (typeof onAfterComplete === 'function') onAfterComplete('notified');
              showToast('Aviso enviado! A troca só será apagada após a aceitação de todos os envolvidos.');
              return true;
            }
          }
        ]
      });
    }
    window.executeAdminSwapDeletionWithPrompt = executeAdminSwapDeletionWithPrompt;

    function getCancellationPendingTargets(rule, requesterId) {
      const reqId = Number(requesterId);
      if (!rule || !reqId) return [];

      if (rule.category === 'normal') {
        const e1 = Number(rule.el1 || 0);
        const e2 = Number(rule.el2 || 0);
        const otherId = reqId === e1 ? e2 : e1;
        return (otherId > 0 && otherId !== reqId && elementHasEmail(otherId)) ? [otherId] : [];
      }

      const certasIds = [Number(rule.elA), Number(rule.elB), Number(rule.elC)]
        .filter((pid) => !Number.isNaN(pid) && pid > 0 && pid !== reqId && elementHasEmail(pid));
      return Array.from(new Set(certasIds));
    }

    function initiateOrAgreeSwapCancellation(rule, actingUid) {
      const uid = Number(actingUid);
      if (!rule || !uid) return { action: 'none' };

      if (!rule.cancellationRequest || typeof rule.cancellationRequest !== 'object') {
        const targets = getCancellationPendingTargets(rule, uid);
        if (targets.length === 0) {
          return { action: 'delete_now' };
        }
        delete rule.lastCancellationDeclined;
        rule.cancellationRequest = {
          requestedById: uid,
          agreedByIds: [uid],
          pendingForIds: targets,
          createdAt: new Date().toISOString()
        };
        return { action: 'requested', pendingForIds: targets };
      }

      const cr = rule.cancellationRequest;
      cr.agreedByIds = Array.isArray(cr.agreedByIds) ? cr.agreedByIds.map(Number) : [];
      if (!cr.agreedByIds.includes(uid)) {
        cr.agreedByIds.push(uid);
      }
      cr.pendingForIds = (Array.isArray(cr.pendingForIds) ? cr.pendingForIds : [])
        .map(Number)
        .filter((pid) => pid !== uid && !cr.agreedByIds.includes(pid));

      if (cr.pendingForIds.length === 0) {
        return { action: 'delete_now' };
      }
      return { action: 'still_waiting', pendingForIds: cr.pendingForIds };
    }

    function declineSwapCancellation(rule, actingUid) {
      const uid = Number(actingUid);
      if (!rule) return null;
      const cr = rule.cancellationRequest && typeof rule.cancellationRequest === 'object'
        ? rule.cancellationRequest
        : null;
      const requestedById = cr ? Number(cr.requestedById || 0) : 0;
      delete rule.cancellationRequest;
      if (requestedById > 0 && requestedById !== uid) {
        rule.lastCancellationDeclined = {
          declinedById: uid,
          requestedById,
          declinedAt: new Date().toISOString()
        };
      }
      return { requestedById, declinedById: uid };
    }

    function getPendingCancellationNotificationsForMe() {
      const uid = getCurrentUserId();
      if (!uid) return [];
      return (appState.swapRules || []).filter((r) => {
        if (!r || !r.cancellationRequest || typeof r.cancellationRequest !== 'object') return false;
        const cr = r.cancellationRequest;
        if (Number(cr.requestedById) === uid) return false;
        const pendingFor = Array.isArray(cr.pendingForIds) ? cr.pendingForIds.map(Number) : [];
        return pendingFor.includes(uid);
      });
    }

    function loadSession() {
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw);
        if (!s || !s.email) return null;
        const emailLower = String(s.email).trim().toLowerCase();

        if (s.isGuest || Number(s.level) === 3) {
          const g = (appState.guests || []).find(
            (item) => String(item.email || '').trim().toLowerCase() === emailLower
          );
          if (!g) return null;
          return {
            id: Number(g.id),
            email: String(g.email).trim(),
            level: 3,
            isGuest: true,
            hostElementId: g.hostElementId ? Number(g.hostElementId) : null,
            preferredElementId: g.preferredElementId ? Number(g.preferredElementId) : null
          };
        }

        const el = appState.elements.find(
          (e) => Number(e.id) === Number(s.id) &&
            String(e.email || '').trim().toLowerCase() === emailLower
        ) || appState.elements.find(
          (e) => String(e.email || '').trim().toLowerCase() === emailLower
        );
        if (!el) return null;
        return { id: Number(el.id), email: String(el.email).trim(), level: Number(el.level || 2), isGuest: false };
      } catch (e) {
        return null;
      }
    }

    function saveSession(userObj) {
      currentUser = userObj;
      try {
        if (userObj) localStorage.setItem(SESSION_KEY, JSON.stringify(userObj));
        else localStorage.removeItem(SESSION_KEY);
      } catch (e) {}
    }

    let autoOpenedNotifModalForUser = null;

    function getAcceptedBroadcastResponsesForRequester(rule, uid) {
      if (!rule || rule.category !== 'normal' || rule.status !== 'pending') return [];
      if (Number(rule.el1) !== Number(uid) && Number(rule.requestedBy) !== Number(uid)) return [];
      const isMulti = Boolean(rule.isBroadcast) || (Array.isArray(rule.targetIds) && rule.targetIds.length > 1) || (Array.isArray(rule.acceptedBy) && rule.acceptedBy.length > 0);
      if (!isMulti) return [];

      const list = [];
      const seenIds = new Set();
      if (Array.isArray(rule.acceptedBy)) {
        rule.acceptedBy.forEach((entry) => {
          const cid = Number(entry && entry.elementId);
          if (cid > 0 && !seenIds.has(cid)) {
            seenIds.add(cid);
            list.push({
              elementId: cid,
              endDate: entry.endDate || '',
              shiftCode2: entry.shiftCode2 || '',
              acceptedAt: entry.acceptedAt || ''
            });
          }
        });
      }
      // Compatibilidade com pedidos onde approvals[cid] === true antes de existir acceptedBy
      if (rule.approvals && typeof rule.approvals === 'object') {
        Object.keys(rule.approvals).forEach((k) => {
          const cid = Number(k);
          if (cid > 0 && cid !== Number(rule.el1) && rule.approvals[k] === true && !seenIds.has(cid)) {
            seenIds.add(cid);
            list.push({
              elementId: cid,
              endDate: rule.endDate || '',
              shiftCode2: rule.shiftCode2 || '',
              acceptedAt: ''
            });
          }
        });
      }
      return list;
    }

    function getPendingSwapsAwaitingMe() {
      const uid = getCurrentUserId();
      if (!uid) return [];
      return appState.swapRules.filter((r) => {
        if (r.status !== 'pending') return false;
        // Caso 1: Pedido dirigido a este elemento e ainda não aceitou
        if (r.approvals && r.approvals[uid] === false) return true;
        // Caso 2: Este elemento pediu troca para vários e já há pelo menos 1 aceitação para escolher/autorizar
        const responses = getAcceptedBroadcastResponsesForRequester(r, uid);
        if (responses.length > 0) return true;
        return false;
      });
    }

    function getPendingSwapsRequestedByOrInvolvingMe() {
      const uid = getCurrentUserId();
      if (!uid) return [];
      return appState.swapRules.filter((r) => {
        if (r.status !== 'pending') return false;
        if (isAdmin()) return true;
        return getSwapParticipants(r).includes(uid) || Number(r.requestedBy) === uid;
      });
    }

    function formatShiftSiglaAndLabel(code) {
      if (!code) return '';
      const cleanCode = String(code).split('|')[0].trim();
      if (cleanCode.includes('+')) {
        return cleanCode.split('+').map((part) => {
          const c = part.trim();
          const cfg = getShiftConfig(c);
          const sigla = cfg.code || c;
          const hours = cfg.hours ? ` (${cfg.hours})` : '';
          return `${sigla}${hours}`;
        }).join(' + ');
      }
      const cfg = getShiftConfig(cleanCode);
      const sigla = cfg.code || cleanCode;
      const label = cfg.label || '';
      const hours = cfg.hours ? ` (${cfg.hours})` : '';
      return label && label !== sigla ? `${sigla} — ${label}${hours}` : `${sigla}${hours}`;
    }

    const BROWSER_NOTIF_SEEN_KEY = 'turnos_ep_browser_notif_seen_v1';

    function getSeenBrowserNotifKeysSet() {
      try {
        const raw = localStorage.getItem(BROWSER_NOTIF_SEEN_KEY);
        if (!raw) return new Set();
        const arr = JSON.parse(raw);
        return new Set(Array.isArray(arr) ? arr.map(String) : []);
      } catch (e) {
        return new Set();
      }
    }

    function markBrowserNotifKeysSeen(keys) {
      if (!Array.isArray(keys) || keys.length === 0) return;
      try {
        const set = getSeenBrowserNotifKeysSet();
        keys.forEach((k) => { if (k) set.add(String(k)); });
        const trimmed = Array.from(set).slice(-250);
        localStorage.setItem(BROWSER_NOTIF_SEEN_KEY, JSON.stringify(trimmed));
      } catch (e) {}
    }

    function requestBrowserNotificationPermissionFromGesture() {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        showToast('Este navegador não suporta notificações pop-up.');
        return Promise.resolve('unsupported');
      }
      if (Notification.permission === 'granted') {
        showToast('Alertas pop-up já estão ativos no navegador.');
        return Promise.resolve('granted');
      }
      if (Notification.permission === 'denied') {
        showToast('As notificações estão bloqueadas nas definições do navegador.');
        return Promise.resolve('denied');
      }
      return Notification.requestPermission().then((perm) => {
        if (perm === 'granted') {
          showToast('🔔 Alertas pop-up ativados com sucesso!');
        } else {
          showToast('Permissão de notificações pop-up não concedida.');
        }
        if (typeof updateBrowserNotifPermissionBanner === 'function') {
          updateBrowserNotifPermissionBanner();
        }
        return perm;
      }).catch(() => 'denied');
    }

    function triggerBrowserSwapPopup(title, bodyText, tagKey) {
      if (typeof window === 'undefined' || !('Notification' in window)) return false;
      if (Notification.permission !== 'granted') return false;
      try {
        const notif = new Notification(title, {
          body: bodyText,
          tag: tagKey || `turnos-ep-${Date.now()}`,
          icon: './1000101809.png',
          badge: './1000101809.png'
        });
        notif.onclick = function () {
          try { window.focus(); } catch (e) {}
          try { notif.close(); } catch (e) {}
          if (typeof openNotificationsModal === 'function') {
            openNotificationsModal();
          }
        };
        return true;
      } catch (e) {
        return false;
      }
    }

    function buildCertasShiftsSummaryList(rule) {
      if (!rule || rule.category !== 'certas') return [];
      const eA = getElementById(rule.elA);
      const eB = getElementById(rule.elB);
      const eC = getElementById(rule.elC);
      const nA = eA ? formatElementShortLabel(eA) : 'A';
      const nB = eB ? formatElementShortLabel(eB) : 'B';
      const nC = eC ? formatElementShortLabel(eC) : 'C';
      if (rule.subType === '1_2') {
        return [
          `A (${nA}): ${getCustomShiftSigla('T3')} (16-00)`,
          `B (${nB}): ${getCustomShiftSigla('T1')} (08-16)`,
          `C (${nC}): ${getCustomShiftSigla('T0')} (00-08)`
        ];
      }
      const elev = rule.elevador || '16-00';
      if (elev === '08-16') {
        return [
          `A (${nA}): ${getCustomShiftSigla('T1')} (08-16)`,
          `B (${nB}): ${getCustomShiftSigla('T3')} (16-00)`,
          `C (${nC}): ${getCustomShiftSigla('T0')} (00-08)`
        ];
      }
      return [
        `A (${nA}): ${getCustomShiftSigla('T3')} (16-00) [${elev}]`,
        `B (${nB}): ${getCustomShiftSigla('T1')} (08-16)`,
        `C (${nC}): ${getCustomShiftSigla('T0')} (00-08)`
      ];
    }

    function buildSwapEmailInfoPayload(rule, customTargetIds = null) {
      if (!rule) return { tipoLabel: '', datesLabel: '', shiftsLabel: '', participantsLabel: '', recipientsEmails: [] };
      const isCertas = rule.category === 'certas';
      const tipoLabel = isCertas
        ? (rule.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${rule.elevador || '16-00'})`)
        : 'Troca Normal';

      const datesLabel = rule.endDate
        ? (rule.startDate === rule.endDate
          ? formatDatePT(rule.startDate)
          : `${formatDatePT(rule.startDate)} a ${formatDatePT(rule.endDate)}`)
        : formatDatePT(rule.startDate || '');

      const shiftsParts = [];
      if (isCertas) {
        const list = Array.isArray(rule.certasShiftsSummary) && rule.certasShiftsSummary.length > 0
          ? rule.certasShiftsSummary
          : buildCertasShiftsSummaryList(rule);
        if (list.length > 0) shiftsParts.push(list.join(' • '));
      } else {
        if (rule.shiftCode1 || rule.shiftCode) {
          shiftsParts.push(`Troca: ${formatShiftCodeAndHoursForUser(rule.shiftCode1 || rule.shiftCode)}`);
        }
        if (rule.shiftCode2) {
          const cleanC2 = String(rule.shiftCode2).split('|')[0];
          shiftsParts.push(`Destroca: ${formatShiftCodeAndHoursForUser(cleanC2)}`);
        }
      }
      const shiftsLabel = shiftsParts.join(' | ');

      const participantIds = getSwapParticipants(rule);
      const participantsLabel = participantIds
        .map((pid) => {
          const el = getElementById(pid);
          return el ? formatElementShortLabel(el) : `Elemento ${pid}`;
        })
        .join(', ');

      const requesterId = Number(rule.requestedBy || rule.el1 || 0);
      const emailTargetIds = Array.isArray(customTargetIds) && customTargetIds.length > 0
        ? customTargetIds.map(Number)
        : participantIds.filter((pid) => !(rule.status === 'pending' && Number(pid) === requesterId));

      const recipientsEmails = Array.from(
        new Set(
          emailTargetIds
            .map((pid) => {
              const el = getElementById(pid);
              return el && el.email ? String(el.email).trim() : '';
            })
            .filter(Boolean)
        )
      );

      return { tipoLabel, datesLabel, shiftsLabel, participantsLabel, recipientsEmails };
    }

    async function dispatchImmediateSwapEmailNotification(rule, eventType = 'created', customTargetIds = null, extraContext = {}) {
      if (!rule) return;

      // Nas Trocas Certas, o envio por email aplica-se apenas ao pedido inicial (e a pedidos/confirmações de anulação).
      // Aceitações parciais e passagem a autorizada/oficializada são notificadas apenas na app.
      if (rule.category === 'certas' && (eventType === 'accepted' || eventType === 'approved')) {
        return;
      }

      const info = buildSwapEmailInfoPayload(rule, customTargetIds);
      if (!info.recipientsEmails || info.recipientsEmails.length === 0) return;

      const cfg = window.scriptSyncCfg;
      if (!cfg || !cfg.execUrl || !cfg.secret) {
        showToast('⚠️ Configure a APP_SECRET para enviar emails automaticamente.');
        return;
      }

      if (typeof pushToAppsScript === 'function') {
        await pushToAppsScript('saveAll', true);
      }

      const appUrl = 'https://bet0silva.github.io/turnosEP/';
      const isAccepted = eventType === 'accepted';
      const isApproved = !isAccepted && (rule.status === 'approved' || eventType === 'approved');
      const isCancellationReq = eventType === 'cancellation_request';
      const isRejected = eventType === 'rejected';
      const isCancelled = eventType === 'cancelled';

      let subject = '';
      let lines = [];

      if (isRejected) {
        const rejectorId = Number((extraContext && extraContext.rejectedById) || getCurrentUserId() || 0);
        const rejEl = rejectorId ? getElementById(rejectorId) : null;
        const rejName = rejEl ? formatElementShortLabel(rejEl) : 'O colega';
        subject = `Turnos EP — ${rejName} recusou o seu pedido de ${info.tipoLabel} (${info.datesLabel})`;
        lines = [
          'Olá,',
          '',
          `O colega ${rejName} recusou o seu pedido de ${info.tipoLabel}:`,
          `• Tipo: ${info.tipoLabel}`,
          `• Data(s): ${info.datesLabel}`
        ];
        if (info.shiftsLabel) lines.push(`• Turno(s): ${info.shiftsLabel}`);
        lines.push(
          '',
          `Consulte a aplicação Turnos EP em: ${appUrl}`
        );
      } else if (isCancellationReq) {
        const crObj = rule.cancellationRequest || {};
        const reqEl = crObj.requestedById ? getElementById(crObj.requestedById) : null;
        const reqName = reqEl ? formatElementShortLabel(reqEl) : (crObj.requestedByAdmin ? 'Administrador' : 'Um elemento');
        subject = `Turnos EP — Pedido de anulação de ${info.tipoLabel} (${info.datesLabel})`;
        lines = [
          'Olá,',
          '',
          `O elemento ${reqName} pretende anular a ${info.tipoLabel} e pergunta se aceita/concorda com a anulação:`,
          `• Tipo: ${info.tipoLabel}`,
          `• Data(s): ${info.datesLabel}`
        ];
        if (info.shiftsLabel) lines.push(`• Turno(s): ${info.shiftsLabel}`);
        lines.push(
          `• Elementos: ${info.participantsLabel}`,
          '',
          `Abra a app "Turnos EP" para aceitar ou recusar a anulação: ${appUrl}`
        );
      } else if (isCancelled) {
        subject = `Turnos EP — ${info.tipoLabel} anulada (${info.datesLabel})`;
        lines = [
          'Olá,',
          '',
          `A ${info.tipoLabel} foi anulada e a escala foi revertida para o estado normal:`,
          `• Tipo: ${info.tipoLabel}`,
          `• Data(s): ${info.datesLabel}`,
          `• Elementos: ${info.participantsLabel}`,
          '',
          `Consulte o calendário atualizado em: ${appUrl}`
        ];
      } else if (isAccepted) {
        const acceptorId = Number((extraContext && extraContext.acceptedById) || getCurrentUserId() || 0);
        const accEl = acceptorId ? getElementById(acceptorId) : null;
        const accName = accEl ? formatElementShortLabel(accEl) : 'Um colega';
        const chosenDestroca = extraContext && extraContext.destrocaDate ? formatDatePT(extraContext.destrocaDate) : '';
        const chosenShift2Raw = extraContext && extraContext.shiftCode2 ? String(extraContext.shiftCode2).split('|')[0] : '';
        const chosenShift2Desc = chosenShift2Raw ? formatShiftCodeAndHoursForUser(chosenShift2Raw) : '';

        subject = `Turnos EP — ${accName} aceitou o seu pedido de ${info.tipoLabel} (${formatDatePT(rule.startDate || '')})`;
        lines = [
          'Olá,',
          '',
          `O colega ${accName} aceitou o seu pedido de ${info.tipoLabel}:`,
          `• Dia da Troca: ${formatDatePT(rule.startDate || '')}`
        ];
        if (rule.shiftCode1 || rule.shiftCode) {
          lines.push(`• Turno da Troca: ${formatShiftCodeAndHoursForUser(rule.shiftCode1 || rule.shiftCode)}`);
        }
        if (chosenDestroca) {
          lines.push(`• Dia da Destroca proposto: ${chosenDestroca}${chosenShift2Desc ? ` (${chosenShift2Desc})` : ''}`);
        } else {
          lines.push('• Destroca: Sem destroca definida');
        }
        lines.push(
          '',
          `Aceda à aplicação Turnos EP para escolher/oficializar a troca: ${appUrl}`
        );
      } else {
        subject = isApproved
          ? `Turnos EP — ${info.tipoLabel} oficializada (${info.datesLabel})`
          : `Turnos EP — Pedido de ${info.tipoLabel} (${info.datesLabel})`;
        lines = [
          'Olá,',
          '',
          isApproved
            ? 'A troca ficou oficializada/autorizada no Turnos EP:'
            : 'Foi registado um pedido de troca que envolve a sua escala no Turnos EP:',
          `• Tipo: ${info.tipoLabel}`,
          `• Data(s): ${info.datesLabel}`
        ];
        if (info.shiftsLabel) lines.push(`• Turno(s): ${info.shiftsLabel}`);
        lines.push(
          `• Elementos: ${info.participantsLabel}`,
          '',
          `Aceda à aplicação Turnos EP para consultar ou responder: ${appUrl}`
        );
      }

      const emailPayload = {
        to: info.recipientsEmails.join(','),
        subject,
        body: lines.join('\n'),
        name: 'Turnos EP',
        senderName: 'Turnos EP'
      };

      if (typeof window.sendSwapEmailViaAppsScript === 'function') {
        await window.sendSwapEmailViaAppsScript(emailPayload, false);
        return;
      }

      const payloadBody = JSON.stringify({
        key: cfg.secret,
        secret: cfg.secret,
        action: 'sendSwapEmail',
        emailPayload
      });

      try {
        const res = await fetch(cfg.execUrl, {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          cache: 'no-store',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payloadBody
        });
        const json = await res.json().catch(() => null);
        if (json && json.ok) {
          showToast(`📧 Email enviado automaticamente para ${info.recipientsEmails.length} colega(s).`);
        } else {
          showToast(`⚠️ Erro ao enviar email: ${(json && json.error) || 'verifique o script.'}`);
        }
      } catch (err) {
        try {
          await fetch(cfg.execUrl, {
            method: 'POST',
            mode: 'no-cors',
            cache: 'no-store',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: payloadBody
          });
          showToast(`📧 Pedido de envio de email submetido para ${info.recipientsEmails.length} colega(s).`);
        } catch (e2) {
          showToast('⚠️ Falha de rede ao tentar enviar o email.');
        }
      }
    }

    function getCertasAcceptanceNotificationsForMe() {
      const uid = getCurrentUserId();
      if (!uid) return [];
      return (appState.swapRules || []).filter((r) => {
        if (!r || r.category !== 'certas' || r.status !== 'pending') return false;
        if (!Array.isArray(r.certasAcceptances) || r.certasAcceptances.length === 0) return false;
        return r.certasAcceptances.some((acc) => {
          if (!acc || Number(acc.acceptedById) === Number(uid)) return false;
          const dismissedBy = Array.isArray(acc.dismissedBy) ? acc.dismissedBy.map(Number) : [];
          if (dismissedBy.includes(Number(uid))) return false;
          const recipients = Array.isArray(acc.notifyIds) && acc.notifyIds.length > 0
            ? acc.notifyIds.map(Number)
            : getSwapParticipants(r).filter((pid) => Number(pid) !== Number(acc.acceptedById));
          return recipients.includes(Number(uid));
        });
      });
    }

    function getRejectedSwapNotificationsForMe() {
      const uid = getCurrentUserId();
      if (!uid) return [];
      return (appState.swapRules || []).filter((r) => {
        if (!r) return false;
        if (Array.isArray(r.rejectionNotifications)) {
          return r.rejectionNotifications.some(
            (n) => n && Number(n.recipientId) === Number(uid) && !n.dismissed
          );
        }
        return false;
      });
    }

    function addRejectionNotificationToRule(rule, recipientId, rejectedById) {
      if (!rule || !recipientId) return;
      if (!Array.isArray(rule.rejectionNotifications)) rule.rejectionNotifications = [];
      rule.rejectionNotifications.push({
        id: Date.now() + Math.floor(Math.random() * 1000),
        recipientId: Number(recipientId),
        rejectedById: Number(rejectedById || 0),
        startDate: rule.startDate || '',
        shiftCode1: rule.shiftCode1 || rule.shiftCode || '',
        endDate: rule.endDate || '',
        shiftCode2: rule.shiftCode2 || '',
        createdAt: new Date().toISOString(),
        dismissed: false
      });
    }

    function getFirstPendingSwapDateForCurrentUser() {
      const uid = getCurrentUserId();
      const selElId = appState && appState.selectedElement ? Number(appState.selectedElement) : 0;
      const allPending = (appState.swapRules || []).filter((r) => {
        if (!r || r.status !== 'pending') return false;
        if (!r.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(r.startDate)) return false;
        if (isAdmin()) return true;
        if (!uid) return false;
        return getSwapParticipants(r).includes(uid) || Number(r.requestedBy) === uid;
      });
      if (allPending.length === 0) return null;

      const pickEarliestOrUpcoming = (rulesList) => {
        const dates = rulesList.map((r) => r.startDate).sort();
        if (dates.length === 0) return null;
        const todayISO = formatDateISO(new Date());
        return dates.find((d) => d >= todayISO) || dates[0];
      };

      if (selElId > 0) {
        const forSelected = allPending.filter((r) => getSwapParticipants(r).includes(selElId) || Number(r.requestedBy) === selElId);
        const pickedForSel = pickEarliestOrUpcoming(forSelected);
        if (pickedForSel) return pickedForSel;
      }

      return pickEarliestOrUpcoming(allPending);
    }
    window.getFirstPendingSwapDateForCurrentUser = getFirstPendingSwapDateForCurrentUser;

    function jumpCalendarToSwapDate(dateISO, includePending = false) {
      if (!dateISO || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateISO).trim())) return false;
      const cleanISO = String(dateISO).trim();
      if (includePending && typeof swapVisibilityMode !== 'undefined' && !isGuest()) {
        swapVisibilityMode = 'all_with_pending';
        if (typeof syncSwapVisibilityFilterUI === 'function') syncSwapVisibilityFilterUI();
      }
      if (typeof appState === 'object' && appState) {
        appState.focusedDate = cleanISO;
        if (appState.viewMode !== 'month') {
          appState.viewMode = 'month';
          if (typeof syncControlsUI === 'function') syncControlsUI();
        }
        if (typeof saveState === 'function') saveState(false, true);
        if (typeof renderActiveView === 'function') renderActiveView();
      }
      const dtObj = parseDateISO(cleanISO);
      const yr = dtObj.getFullYear();
      const mo = dtObj.getMonth();
      setTimeout(() => {
        const container = document.getElementById('monthContinuousView');
        const scrollEl = document.getElementById('calendarScrollContainer');
        const targetBlock = container && container.querySelector(`.month-block[data-year="${yr}"][data-month="${mo}"]`);
        if (targetBlock && scrollEl) {
          scrollEl.scrollTop = Math.max(0, targetBlock.offsetTop - scrollEl.offsetTop);
        } else if (typeof scrollToMonth === 'function') {
          scrollToMonth(yr, mo, 'auto');
        }
      }, 40);
      return true;
    }
    window.jumpCalendarToSwapDate = jumpCalendarToSwapDate;

    function getFinalizedSwapNotificationsForMe() {
      const uid = getCurrentUserId();
      if (!uid) return [];
      return appState.swapRules.filter((r) => {
        if (!r || r.status !== 'approved') return false;
        const reqCheckId = Number(r.requestedBy || (r.category === 'certas' ? r.elA : r.el1) || 0);
        const otherParts = getSwapParticipants(r).filter((pid) => Number(pid) !== reqCheckId);
        if (r.noEmailAutoApproved || (otherParts.length > 0 && otherParts.every((pid) => !elementHasEmail(pid)))) {
          return false;
        }
        if (r.category === 'certas' && Array.isArray(r.certasFinalNotifications)) {
          return r.certasFinalNotifications.some(
            (n) => n && Number(n.recipientId) === Number(uid) && !n.dismissed
          );
        }
        if (!r.finalConfirmationNotification) return false;
        const notif = r.finalConfirmationNotification;
        return Number(notif.recipientId) === Number(uid) && !notif.dismissed;
      });
    }

    function evaluateAndTriggerBrowserPopups(uid, awaitingMe, certasAcceptances, finalizedForMe, cancelReqsForMe = [], rejectedForMe = []) {
      if (!uid) return;
      const seen = getSeenBrowserNotifKeysSet();
      const newlySeen = [];

      cancelReqsForMe.forEach((r) => {
        const key = `cancel_req_${uid}_${r.id}`;
        if (!seen.has(key)) {
          newlySeen.push(key);
          const reqEl = getElementById(r.cancellationRequest && r.cancellationRequest.requestedById);
          const reqName = reqEl ? getFirstAndLastName(reqEl.name) : 'Um elemento';
          triggerBrowserSwapPopup(
            'Turnos EP — Pedido de Anulação de Troca',
            `${reqName} pretende anular a troca (${formatDatePT(r.startDate)}). Clique para aceitar ou recusar.`,
            key
          );
        }
      });

      awaitingMe.forEach((r) => {
        const key = `awaiting_${uid}_${r.id}`;
        if (!seen.has(key)) {
          newlySeen.push(key);
          const isCertas = r.category === 'certas';
          const tipo = isCertas
            ? (r.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${r.elevador || '16-00'})`)
            : 'Troca Normal';
          const reqEl = getElementById(r.requestedBy || r.el1);
          const reqName = reqEl ? getFirstAndLastName(reqEl.name) : 'Um colega';
          const responses = !isCertas ? getAcceptedBroadcastResponsesForRequester(r, uid) : [];
          if (responses.length > 0 && Number(r.el1) === Number(uid)) {
            const lastResp = responses[responses.length - 1];
            const accEl = getElementById(lastResp.elementId);
            const accName = accEl ? getFirstAndLastName(accEl.name) : 'Um colega';
            triggerBrowserSwapPopup(
              'Turnos EP — Troca Aceite',
              `${accName} aceitou o seu pedido de troca (${formatDatePT(r.startDate)}). Clique para escolher/autorizar.`,
              key
            );
          } else {
            triggerBrowserSwapPopup(
              `Turnos EP — Novo Pedido (${tipo})`,
              `${reqName} enviou um pedido de ${tipo} (${formatDatePT(r.startDate)}). Clique para responder.`,
              key
            );
          }
        }
      });

      certasAcceptances.forEach((r) => {
        const pendingAccs = (r.certasAcceptances || []).filter((acc) => {
          if (!acc || Number(acc.acceptedById) === Number(uid)) return false;
          const dismissedBy = Array.isArray(acc.dismissedBy) ? acc.dismissedBy.map(Number) : [];
          return !dismissedBy.includes(Number(uid));
        });
        pendingAccs.forEach((acc) => {
          const key = `certa_acc_${uid}_${r.id}_${acc.acceptedById}`;
          if (!seen.has(key)) {
            newlySeen.push(key);
            const accEl = getElementById(acc.acceptedById);
            const accName = accEl ? getFirstAndLastName(accEl.name) : 'Um elemento';
            const tipo = r.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${r.elevador || '16-00'})`;
            triggerBrowserSwapPopup(
              `Turnos EP — Aceitação em ${tipo}`,
              `${accName} aceitou a ${tipo} (${formatDatePT(r.startDate)} a ${formatDatePT(r.endDate)}).`,
              key
            );
          }
        });
      });

      finalizedForMe.forEach((r) => {
        const key = `final_${uid}_${r.id}`;
        if (!seen.has(key)) {
          newlySeen.push(key);
          const tipo = r.category === 'certas'
            ? (r.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${r.elevador || '16-00'})`)
            : 'Troca Normal';
          triggerBrowserSwapPopup(
            `Turnos EP — ${tipo} Oficializada`,
            `A ${tipo} (${formatDatePT(r.startDate)}${r.endDate ? ' a ' + formatDatePT(r.endDate) : ''}) ficou oficializada no Calendário.`,
            key
          );
        }
      });

      (rejectedForMe || []).forEach((r) => {
        const activeRej = (r.rejectionNotifications || []).filter(
          (n) => n && Number(n.recipientId) === Number(uid) && !n.dismissed
        );
        activeRej.forEach((n) => {
          const key = `rej_${uid}_${r.id}_${n.id || n.rejectedById || ''}`;
          if (!seen.has(key)) {
            newlySeen.push(key);
            const rejEl = getElementById(n.rejectedById);
            const rejName = rejEl ? getFirstAndLastName(rejEl.name) : 'Um colega';
            triggerBrowserSwapPopup(
              'Turnos EP — Pedido de Troca Recusado',
              `${rejName} recusou o seu pedido de troca (${formatDatePT(n.startDate || r.startDate)}).`,
              key
            );
          }
        });
      });

      if (newlySeen.length > 0) {
        markBrowserNotifKeysSeen(newlySeen);
      }
    }

    function updatePendingSwapsFilterBadge() {
      const badge = document.getElementById('swapPendingBadgeCount');
      if (!badge) return;
      if (isGuest()) {
        badge.classList.add('hidden');
        return;
      }
      const pendingRules = getPendingSwapsRequestedByOrInvolvingMe();
      const count = pendingRules.length;
      if (count > 0) {
        badge.textContent = String(count);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }

    function updateNotificationsBadge(notifyIfIncreased = false) {
      updatePendingSwapsFilterBadge();
      const cancelReqsForMe = getPendingCancellationNotificationsForMe();
      const awaitingMe = getPendingSwapsAwaitingMe();
      const certasAcceptances = getCertasAcceptanceNotificationsForMe();
      const finalizedForMe = getFinalizedSwapNotificationsForMe();
      const rejectedForMe = getRejectedSwapNotificationsForMe();
      const count = cancelReqsForMe.length + awaitingMe.length + certasAcceptances.length + finalizedForMe.length + rejectedForMe.length;
      const badge = document.getElementById('notifBadgeCount');
      const bellIcon = document.getElementById('notifBellIcon');
      const bellBtn = document.getElementById('btnOpenNotifications');
      if (badge) {
        if (count > 0) {
          badge.textContent = String(count);
          badge.classList.remove('hidden');
        } else {
          badge.classList.add('hidden');
        }
      }
      if (bellIcon) {
        bellIcon.classList.toggle('bell-shake-anim', count > 0);
      }
      if (bellBtn) {
        bellBtn.classList.toggle('border-amber-400/70', count > 0);
        bellBtn.classList.toggle('text-amber-300', count > 0);
      }
      const drawerBadge = document.getElementById('drawerNotifBadge');
      if (drawerBadge) {
        if (count > 0) {
          drawerBadge.textContent = String(count);
          drawerBadge.classList.remove('hidden');
        } else {
          drawerBadge.classList.add('hidden');
        }
      }
      const uidNow = getCurrentUserId();
      const acceptedSig = uidNow
        ? awaitingMe.map((r) => `${r.id}:${getAcceptedBroadcastResponsesForRequester(r, uidNow).map((x) => x.elementId).join(',')}`).join('|')
        : '';
      const hasNewAcceptance = Boolean(
        notifyIfIncreased &&
        acceptedSig &&
        acceptedSig !== lastAcceptedResponsesSignature &&
        count > 0 &&
        count === lastNotifCount
      );
      if (notifyIfIncreased) {
        evaluateAndTriggerBrowserPopups(uidNow, awaitingMe, certasAcceptances, finalizedForMe, cancelReqsForMe, rejectedForMe);
      }
      if (notifyIfIncreased && (count > lastNotifCount || hasNewAcceptance)) {
        showToast(hasNewAcceptance
          ? '🔔 Um elemento aceitou o seu pedido de troca!'
          : (rejectedForMe.length > 0 && awaitingMe.length === 0
            ? '❌ Um pedido de troca seu foi recusado!'
            : (certasAcceptances.length > 0 && awaitingMe.length === 0
              ? '🔔 Um elemento aceitou uma Troca Certa!'
              : (finalizedForMe.length > 0 && awaitingMe.length === 0
                ? '✅ Uma troca sua foi oficializada no Calendário!'
                : `🔔 Tem ${count} notificação(ões) de troca!`))));
      }
      lastNotifCount = count;
      lastAcceptedResponsesSignature = acceptedSig;
    }

    function maybeAutoOpenNotificationsOnStartup() {
      if (isGuest()) return;
      const uid = getCurrentUserId();
      if (!uid) return;
      if (autoOpenedNotifModalForUser === uid) return;
      const cancelReqsForMe = getPendingCancellationNotificationsForMe();
      const awaitingMe = getPendingSwapsAwaitingMe();
      const certasAcceptances = getCertasAcceptanceNotificationsForMe();
      const finalizedForMe = getFinalizedSwapNotificationsForMe();
      const rejectedForMe = getRejectedSwapNotificationsForMe();
      if (cancelReqsForMe.length > 0 || awaitingMe.length > 0 || certasAcceptances.length > 0 || finalizedForMe.length > 0 || rejectedForMe.length > 0) {
        autoOpenedNotifModalForUser = uid;
        openNotificationsModal();
      }
    }

    function syncSwapVisibilityFilterUI() {
      const btnApp = document.getElementById('btnSwapFilterApproved');
      const btnPend = document.getElementById('btnSwapFilterPending');
      if (!btnApp || !btnPend) return;
      if (swapVisibilityMode === 'approved') {
        btnApp.className = 'px-2 py-1 text-[11px] font-bold rounded-md bg-emerald-600 text-white shadow-xs transition';
        btnPend.className = 'relative px-2 py-1 text-[11px] font-semibold rounded-md text-slate-300 hover:text-white transition';
      } else {
        btnPend.className = 'relative px-2 py-1 text-[11px] font-bold rounded-md bg-amber-500 text-slate-950 shadow-xs transition';
        btnApp.className = 'px-2 py-1 text-[11px] font-semibold rounded-md text-slate-300 hover:text-white transition';
      }
      updatePendingSwapsFilterBadge();
    }

    function applyRoleRestrictionsUI(forceSelectOwn = false) {
      const admin = isAdmin();
      const guest = isGuest();
      const guestObj = guest && currentUser.id ? getGuestById(currentUser.id) : null;
      if (guest && guestObj) {
        currentUser.hostElementId = guestObj.hostElementId ? Number(guestObj.hostElementId) : null;
        currentUser.preferredElementId = guestObj.preferredElementId ? Number(guestObj.preferredElementId) : null;
      }
      const el = !guest && currentUser && currentUser.id ? getElementById(currentUser.id) : null;

      // Exclusivos do Administrador (Nível 1): Backup, Convidados (Nível 3) e Sync Drive (Script)
      document.querySelectorAll('[data-nav="backup"], [data-nav="guests"], [data-nav="script-sync"], #btnOpenScriptSync').forEach((btn) => {
        btn.classList.toggle('hidden', !admin);
      });

      // Nível 3 (Convidado) NÃO vê os botões rápidos de Elementos, Escala e Trocas
      document.querySelectorAll('#btnQuickElements, #btnQuickSchedule, #btnQuickSwaps').forEach((btn) => {
        btn.classList.toggle('hidden', guest);
      });

      // Notificações e filtro de trocas pendentes ocultos para Nível 3
      const notifBtn = document.getElementById('btnOpenNotifications');
      if (notifBtn) notifBtn.classList.toggle('hidden', guest);
      document.querySelectorAll('[data-nav="notifications-history"]').forEach((btn) => {
        btn.classList.toggle('hidden', guest);
      });
      const swapFilterWrap = document.getElementById('btnSwapFilterApproved')?.parentElement;
      if (swapFilterWrap) swapFilterWrap.classList.toggle('hidden', guest);
      if (guest) swapVisibilityMode = 'approved';

      // Controlo de acesso a outros elementos no cabeçalho para Nível 3
      const guestPrefId = guest && currentUser.preferredElementId ? Number(currentUser.preferredElementId) : null;
      const restrictGuestToHost = Boolean(guest && guestPrefId);

      const btnElTrocas = document.getElementById('btnModeElTrocas');
      const btnAll = document.getElementById('btnModeAll');
      if (btnElTrocas) btnElTrocas.classList.toggle('hidden', restrictGuestToHost);
      if (btnAll) btnAll.classList.toggle('hidden', restrictGuestToHost);

      if (restrictGuestToHost) {
        appState.preferredElementId = guestPrefId;
        appState.selectedElement = guestPrefId;
        appState.displayMode = 'individual';
      } else if (el) {
        appState.preferredElementId = Number(el.id);
        if (forceSelectOwn || !appState.selectedElement) {
          appState.selectedElement = Number(el.id);
          appState.displayMode = 'individual';
        }
      }

      const lbl = document.getElementById('drawerUserLabel');
      const lvl = document.getElementById('drawerUserLevel');
      if (lbl) {
        lbl.textContent = guest
          ? (guestObj ? getFirstAndLastName(guestObj.name) : 'Convidado')
          : (el ? formatElementShortLabel(el) : 'Administrador (Inicial)');
      }
      if (lvl) {
        lvl.textContent = admin
          ? 'Nível 1 — Administrador'
          : (guest ? 'Nível 3 — Convidado (Leitura)' : 'Nível 2 — Utilizador');
      }

      syncSwapVisibilityFilterUI();
      updateNotificationsBadge(false);
      if (typeof updateScriptSyncUI === 'function') updateScriptSyncUI();
    }

    let isChangePassModeInLogin = false;

    function resetLoginFormUI() {
      pendingFirstLoginTarget = null;
      isChangePassModeInLogin = false;
      const errEl = document.getElementById('loginErrorText');
      if (errEl) errEl.classList.add('hidden');
      const sub = document.getElementById('loginSubtitle');
      if (sub) sub.textContent = 'Introduza o seu email registado pelo Administrador';
      const pwdWrap = document.getElementById('loginPasswordWrap');
      if (pwdWrap) pwdWrap.classList.remove('hidden');
      const pwdLbl = document.getElementById('loginPasswordLabel');
      if (pwdLbl) pwdLbl.textContent = 'Palavra-passe';
      const confirmWrap = document.getElementById('loginConfirmPasswordWrap');
      if (confirmWrap) confirmWrap.classList.add('hidden');
      const changeSec = document.getElementById('loginChangePassSection');
      if (changeSec) changeSec.classList.add('hidden');
      ['loginCurrentPassInput', 'loginNewPassInput', 'loginNewPassConfirmInput'].forEach((id) => {
        const inp = document.getElementById(id);
        if (inp) inp.value = '';
      });
      const btn = document.getElementById('btnDoLogin');
      if (btn) btn.textContent = 'Entrar';
      const toggleBtn = document.getElementById('btnToggleChangePassInLogin');
      if (toggleBtn) toggleBtn.textContent = '🔑 Alterar palavra-passe';
    }

    function toggleChangePasswordModeInLogin() {
      const errEl = document.getElementById('loginErrorText');
      if (errEl) errEl.classList.add('hidden');
      isChangePassModeInLogin = !isChangePassModeInLogin;
      const changeSec = document.getElementById('loginChangePassSection');
      const pwdWrap = document.getElementById('loginPasswordWrap');
      const confirmWrap = document.getElementById('loginConfirmPasswordWrap');
      const doLoginBtn = document.getElementById('btnDoLogin');
      const toggleBtn = document.getElementById('btnToggleChangePassInLogin');
      const sub = document.getElementById('loginSubtitle');

      if (isChangePassModeInLogin) {
        if (changeSec) changeSec.classList.remove('hidden');
        if (pwdWrap) pwdWrap.classList.add('hidden');
        if (confirmWrap) confirmWrap.classList.add('hidden');
        if (doLoginBtn) doLoginBtn.textContent = 'Guardar Nova Palavra-passe';
        if (toggleBtn) toggleBtn.textContent = '← Voltar ao Login';
        if (sub) sub.textContent = 'Indique o email, a palavra-passe atual e a nova palavra-passe';
        document.getElementById('loginCurrentPassInput')?.focus();
      } else {
        resetLoginFormUI();
      }
    }

    function handleChangePasswordInLogin() {
      const email = (document.getElementById('loginEmailInput').value || '').trim().toLowerCase();
      const currentPass = document.getElementById('loginCurrentPassInput').value || '';
      const newPass = document.getElementById('loginNewPassInput').value || '';
      const newPassConfirm = document.getElementById('loginNewPassConfirmInput').value || '';
      const errEl = document.getElementById('loginErrorText');
      errEl.classList.add('hidden');

      const showErr = (msg) => {
        errEl.textContent = msg;
        errEl.classList.remove('hidden');
      };

      if (!email) return showErr('Introduza o seu email.');

      const el = appState.elements.find((e) => String(e.email || '').trim().toLowerCase() === email);
      const guest = !el
        ? (appState.guests || []).find((g) => String(g.email || '').trim().toLowerCase() === email)
        : null;
      const account = el || guest;

      if (!account) return showErr('Email não encontrado.');
      if (!String(account.password || '').trim()) {
        return showErr('Esta conta ainda não tem palavra-passe definida. Entre normalmente para definir na 1.ª entrada.');
      }
      if (!currentPass) return showErr('Introduza a palavra-passe atual.');
      if (currentPass !== account.password) return showErr('A palavra-passe atual está incorreta.');
      if (newPass.length < 4) return showErr('A nova palavra-passe deve ter pelo menos 4 caracteres.');
      if (newPass !== newPassConfirm) return showErr('A confirmação da nova palavra-passe não coincide.');

      account.password = newPass;
      saveState(true);
      if (typeof pushToAppsScript === 'function') {
        pushToAppsScript('saveAll', true, { allowPasswordOnly: true });
      }
      const savedEmail = email;
      resetLoginFormUI();
      document.getElementById('loginEmailInput').value = savedEmail;
      document.getElementById('loginPasswordInput')?.focus();
      showToast('Palavra-passe alterada com sucesso! Pode agora iniciar sessão.');
    }

    function hasSavedAppSecret() {
      try {
        if (window.scriptSyncCfg && String(window.scriptSyncCfg.secret || '').trim()) {
          return true;
        }
        const raw = localStorage.getItem('turnos_ep_apps_script_cfg_v1');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return Boolean(parsed && String(parsed.secret || '').trim());
      } catch (e) {
        return false;
      }
    }

    function restoreDefaultLoginSubtitleIfIdle() {
      const sub = document.getElementById('loginSubtitle');
      const overlay = document.getElementById('loginOverlay');
      if (!sub || !overlay || overlay.classList.contains('hidden')) return;
      if (typeof isChangePassModeInLogin !== 'undefined' && isChangePassModeInLogin) return;
      if (typeof pendingFirstLoginTarget !== 'undefined' && pendingFirstLoginTarget) return;
      sub.textContent = 'Introduza o seu email registado pelo Administrador';
    }

    function checkLoginOnStartup(isPostSyncCheck = false) {
      const overlay = document.getElementById('loginOverlay');
      if (!hasSavedAppSecret()) {
        currentUser = null;
        if (overlay) overlay.classList.remove('hidden');
        if (typeof openScriptSyncModal === 'function') {
          openScriptSyncModal();
        }
        return;
      }

      let forceReauthForLinkUpdate = false;
      try {
        const lastSig = localStorage.getItem(APP_LINK_VERSION_KEY);
        if (lastSig !== CURRENT_APP_LINK_SIGNATURE) {
          localStorage.setItem(APP_LINK_VERSION_KEY, CURRENT_APP_LINK_SIGNATURE);
          localStorage.removeItem(SESSION_KEY);
          forceReauthForLinkUpdate = true;
        }
      } catch (e) {}

      const hasAnyEmailConfigured =
        appState.elements.some((el) => String(el.email || '').trim() !== '') ||
        (appState.guests || []).some((g) => String(g.email || '').trim() !== '');

      if (!hasAnyEmailConfigured) {
        if (!isPostSyncCheck && typeof pullFromAppsScript === 'function') {
          currentUser = null;
          resetLoginFormUI();
          const sub = document.getElementById('loginSubtitle');
          if (sub) sub.textContent = 'A carregar dados sincronizados do Drive...';
          if (overlay) overlay.classList.remove('hidden');
          return;
        }
        currentUser = { id: 0, email: 'admin@local', level: 1, isGuest: false };
        if (overlay) overlay.classList.add('hidden');
        applyRoleRestrictionsUI(true);
        return;
      }

      const hasSchedulesData = Array.isArray(appState.schedules) && appState.schedules.length > 0;
      if (!isPostSyncCheck && !hasSchedulesData && typeof pullFromAppsScript === 'function') {
        currentUser = null;
        resetLoginFormUI();
        const sub = document.getElementById('loginSubtitle');
        if (sub) sub.textContent = 'A sincronizar escalas do Drive...';
        if (overlay) overlay.classList.remove('hidden');
        return;
      }

      const saved = forceReauthForLinkUpdate ? null : loadSession();
      if (saved) {
        currentUser = saved;
        if (overlay) overlay.classList.add('hidden');
        applyRoleRestrictionsUI(true);
        if (typeof syncControlsUI === 'function') syncControlsUI();
        if (typeof renderActiveView === 'function') renderActiveView();
      } else {
        currentUser = null;
        resetLoginFormUI();
        restoreDefaultLoginSubtitleIfIdle();
        if (overlay) overlay.classList.remove('hidden');
      }
      restoreDefaultLoginSubtitleIfIdle();
    }

    async function handleLoginSubmit() {
      const email = (document.getElementById('loginEmailInput').value || '').trim().toLowerCase();
      const pass = document.getElementById('loginPasswordInput').value || '';
      const confirmPass = document.getElementById('loginConfirmPasswordInput').value || '';
      const errEl = document.getElementById('loginErrorText');
      errEl.classList.add('hidden');

      const showErr = (msg) => {
        errEl.textContent = msg;
        errEl.classList.remove('hidden');
      };

      if (!email) return showErr('Introduza o seu email.');

      const needsDriveRefresh = Boolean(
        typeof pullFromAppsScript === 'function' &&
        hasSavedAppSecret() &&
        (
          !Array.isArray(appState.elements) ||
          appState.elements.length === 0 ||
          !Array.isArray(appState.schedules) ||
          appState.schedules.length === 0 ||
          !appState.elements.some((e) => String(e.email || '').trim().toLowerCase() === email)
        )
      );

      if (needsDriveRefresh) {
        showErr('A atualizar dados do Drive...');
        await pullFromAppsScript(true, { forceApply: true });
        errEl.classList.add('hidden');
      }

      let el = appState.elements.find((e) => String(e.email || '').trim().toLowerCase() === email);
      let guest = !el
        ? (appState.guests || []).find((g) => String(g.email || '').trim().toLowerCase() === email)
        : null;

      const account = el || guest;
      const accountType = el ? 'element' : (guest ? 'guest' : null);

      if (!account) return showErr('Email não autorizado. Contacte o Administrador ou o seu anfitrião.');

      const hasPassword = Boolean(String(account.password || '').trim());

      if (!hasPassword) {
        if (!pendingFirstLoginTarget || pendingFirstLoginTarget.type !== accountType || pendingFirstLoginTarget.id !== Number(account.id)) {
          pendingFirstLoginTarget = { type: accountType, id: Number(account.id) };
          document.getElementById('loginPasswordLabel').textContent = 'Definir Nova Palavra-passe (1.ª Entrada)';
          document.getElementById('loginConfirmPasswordWrap').classList.remove('hidden');
          document.getElementById('loginPasswordInput').value = '';
          document.getElementById('loginConfirmPasswordInput').value = '';
          document.getElementById('loginSubtitle').textContent = `Bem-vindo, ${getFirstAndLastName(account.name)}. Crie a sua palavra-passe de acesso.`;
          document.getElementById('btnDoLogin').textContent = 'Guardar Palavra-passe e Entrar';
          document.getElementById('loginPasswordInput').focus();
          return;
        }
        if (pass.length < 4) return showErr('A palavra-passe deve ter pelo menos 4 caracteres.');
        if (pass !== confirmPass) return showErr('As palavras-passe não coincidem.');

        account.password = pass;
        pendingFirstLoginTarget = null;
        saveState(true);
        var isNewPasswordSet = true;
      } else {
        if (!pass) return showErr('Introduza a sua palavra-passe.');
        if (pass !== account.password) return showErr('Palavra-passe incorreta.');
      }

      if (accountType === 'guest') {
        saveSession({
          id: Number(guest.id),
          email: String(guest.email).trim(),
          level: 3,
          isGuest: true,
          hostElementId: guest.hostElementId ? Number(guest.hostElementId) : null,
          preferredElementId: guest.preferredElementId ? Number(guest.preferredElementId) : null
        });
      } else {
        appState.preferredElementId = Number(el.id);
        appState.selectedElement = Number(el.id);
        appState.displayMode = 'individual';
        saveSession({
          id: Number(el.id),
          email: String(el.email).trim(),
          level: Number(el.level || 2),
          isGuest: false
        });
      }

      appState.viewMode = 'month';
      appState.focusedDate = formatDateISO(new Date());
      document.getElementById('loginOverlay').classList.add('hidden');
      resetLoginFormUI();
      applyRoleRestrictionsUI(true);
      syncControlsUI();
      renderActiveView();
      if (typeof isNewPasswordSet !== 'undefined' && isNewPasswordSet && typeof pushToAppsScript === 'function') {
        pushToAppsScript('saveAll', true, { allowPasswordOnly: true });
      }
      showToast(`Sessão iniciada: ${getFirstAndLastName(account.name)}`);
      maybeAutoOpenNotificationsOnStartup();
    }

    function parseShiftCodesList(codeStr) {
      if (!codeStr) return [];
      const clean = String(codeStr).split('|')[0].trim().toUpperCase();
      if (!clean || clean === 'F' || clean === 'AUTO') return [];
      return clean.split('+').map((c) => c.trim()).filter((c) => WORK_SHIFT_CODES.includes(c));
    }

    function isDoubleShiftSwapSelection(codeStr) {
      return parseShiftCodesList(codeStr).length >= 2;
    }

    function formatShiftCodeAndHoursForUser(code) {
      if (!code) return '';
      const cleanCode = String(code).split('|')[0].trim();
      if (cleanCode.includes('+')) {
        return cleanCode.split('+').map((part) => {
          const c = part.trim();
          const cfg = getShiftConfig(c);
          const sig = cfg.code || c;
          const hrs = cfg.hours ? ` (${cfg.hours})` : '';
          return `${sig}${hrs}`;
        }).join(' + ');
      }
      const cfg = getShiftConfig(cleanCode);
      const sig = cfg.code || cleanCode;
      const hrs = cfg.hours ? ` (${cfg.hours})` : '';
      return `${sig}${hrs}`;
    }

    function getVisualPaybackCandidateOptions(requesterId, coveringElId, dataTroca, visualDateISO, requesterShiftCode = '') {
      const reqId = Number(requesterId);
      const covId = Number(coveringElId);
      if (!reqId || !visualDateISO) return [];

      const reqShiftsList = parseShiftCodesList(requesterShiftCode);
      const isDoubleSwap = reqShiftsList.length >= 2;

      if (isDoubleSwap) {
        if (!covId) return [];
        if (dataTroca && visualDateISO <= dataTroca) return [];
        const requiredSig = [...reqShiftsList].sort().join('+');
        const covStatus = getElementDayStatusForNormalSwap(covId, visualDateISO);
        if (!covStatus.valid || covStatus.isFolga || !covStatus.workShifts || covStatus.workShifts.length < 2) {
          return [];
        }
        if (getShiftCodesSignature(covStatus.workShifts) !== requiredSig) {
          return [];
        }
        if (!canElementCoverDoubleShiftOnDate(reqId, reqShiftsList, visualDateISO)) {
          return [];
        }
        const orderedCodes = covStatus.workShifts.map((w) => String(w.code || '').trim().toUpperCase());
        return [{ realDateISO: visualDateISO, code: orderedCodes.join('+') }];
      }

      if (!covId) {
        if (dataTroca && visualDateISO <= dataTroca) return [];
        const st = getElementDayStatusForNormalSwap(reqId, visualDateISO);
        return (st.valid && st.workShifts.length < 2) ? [{ realDateISO: visualDateISO, code: '' }] : [];
      }

      const results = [];
      const t0Minus1 = getUserT1Minus1();

      if (!t0Minus1) {
        if (dataTroca && visualDateISO <= dataTroca) return [];
        const covStatus = getElementDayStatusForNormalSwap(covId, visualDateISO);
        if (!covStatus.valid || covStatus.isFolga || !covStatus.workShifts || covStatus.workShifts.length === 0) {
          return [];
        }
        covStatus.workShifts.forEach((it) => {
          const code = String(it.code || '').toUpperCase();
          if (canElementCoverShiftOnDate(reqId, code, visualDateISO)) {
            results.push({ realDateISO: visualDateISO, code });
          }
        });
        return results;
      }

      const todayRealStatus = getElementDayStatusForNormalSwap(covId, visualDateISO);
      if ((!dataTroca || visualDateISO > dataTroca) && todayRealStatus.valid && !todayRealStatus.isFolga && todayRealStatus.workShifts) {
        todayRealStatus.workShifts.forEach((it) => {
          const code = String(it.code || '').toUpperCase();
          if (code === 'T0') return;
          if (canElementCoverShiftOnDate(reqId, code, visualDateISO)) {
            results.push({ realDateISO: visualDateISO, code });
          }
        });
      }

      const nextRealDateISO = addDaysISO(visualDateISO, 1);
      if (!dataTroca || nextRealDateISO > dataTroca) {
        const nextRealStatus = getElementDayStatusForNormalSwap(covId, nextRealDateISO);
        if (nextRealStatus.valid && !nextRealStatus.isFolga && nextRealStatus.workShifts) {
          nextRealStatus.workShifts.forEach((it) => {
            const code = String(it.code || '').toUpperCase();
            if (code !== 'T0') return;
            if (canElementCoverShiftOnDate(reqId, 'T0', nextRealDateISO)) {
              results.push({ realDateISO: nextRealDateISO, code: 'T0' });
            }
          });
        }
      }

      return results;
    }

    function toVisualDestrocaDateForT0Minus1(realDateISO, shiftCodeWithTag) {
      if (!realDateISO) return '';
      const cleanCode = String(shiftCodeWithTag || '').split('|')[0].trim().toUpperCase();
      if (getUserT1Minus1() && cleanCode === 'T0') {
        return addDaysISO(realDateISO, -1);
      }
      return realDateISO;
    }

    function fromVisualDestrocaDateForT0Minus1(visualDateISO, shiftCodeWithTag) {
      if (!visualDateISO) return '';
      const cleanCode = String(shiftCodeWithTag || '').split('|')[0].trim().toUpperCase();
      if (getUserT1Minus1() && cleanCode === 'T0') {
        return addDaysISO(visualDateISO, 1);
      }
      return visualDateISO;
    }

    function canRequesterPayBackSwapOnDate(requesterId, coveringElId, dataTroca, candidateDestrocaISO, requesterShiftCode = '') {
      return getVisualPaybackCandidateOptions(requesterId, coveringElId, dataTroca, candidateDestrocaISO, requesterShiftCode).length > 0;
    }

    function buildMiniPaybackCalendarHTML(rule, responderId, year, monthIndex, selectedDateISO) {
      const firstDay = new Date(year, monthIndex, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
      const responderEl = responderId ? getElementById(responderId) : null;
      const requesterEl = rule.el1 ? getElementById(rule.el1) : null;
      const reqShiftCode = rule.shiftCode1 || rule.shiftCode || '';
      const reqShiftLabel = reqShiftCode ? getShiftConfig(String(reqShiftCode).split('|')[0]).code : '';

      let cellsHtml = '';
      for (let i = 0; i < startOffset; i++) {
        cellsHtml += `<div class="h-8"></div>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isRequesterSwapDay = Boolean(rule.startDate && dateISO === rule.startDate);
        const canPay = !isRequesterSwapDay && canRequesterPayBackSwapOnDate(rule.el1, responderId, rule.startDate, dateISO, reqShiftCode);
        const isSelected = selectedDateISO && selectedDateISO === dateISO;

        const respItems = responderId ? getDayItemsForElement(responderId, dateISO) : [];
        const respCodesText = respItems
          .map((it) => getShiftConfig(it.code).code)
          .filter(Boolean)
          .join('+');

        let cls = 'h-8 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-tight transition ';
        if (isSelected) {
          cls += 'bg-sky-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer';
        } else if (isRequesterSwapDay) {
          cls += 'bg-amber-400 text-slate-950 font-extrabold ring-1 ring-amber-200 cursor-not-allowed';
        } else if (canPay) {
          cls += 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shadow-xs';
        } else {
          cls += 'bg-slate-900/60 text-slate-400 cursor-not-allowed';
        }

        const shiftSubCls = (isSelected || isRequesterSwapDay)
          ? 'text-slate-950'
          : (canPay ? 'text-emerald-950' : 'text-slate-300');

        const reqDisplayLabel = reqShiftCode
          ? (parseShiftCodesList(reqShiftCode).map((c) => getShiftConfig(c).code).join('+') || reqShiftLabel)
          : '';
        const cellSubText = isRequesterSwapDay
          ? (reqDisplayLabel || respCodesText || 'Troca')
          : (respCodesText || '—');

        cellsHtml += `<button type="button" data-date="${dateISO}" data-can-pay="${canPay ? '1' : '0'}" class="mini-payback-day ${cls}">
          <span>${d}</span>
          <span class="text-[8px] font-black tracking-tighter ${shiftSubCls}">${cellSubText}</span>
        </button>`;
      }

      return `
        <div class="bg-slate-950/90 border border-slate-700 rounded-xl p-2 space-y-1.5 mt-1.5">
          <div class="flex items-center justify-between gap-1">
            <button type="button" class="mini-cal-prev px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
            <span class="text-[10px] font-extrabold text-white">
              ${MONTH_NAMES[monthIndex]} ${year}${responderEl ? ` <span class="text-sky-300 font-semibold">• Turnos: ${getFirstAndLastName(responderEl.name)}</span>` : ''}
            </span>
            <button type="button" class="mini-cal-next px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
            <div>S</div><div>T</div><div>Q</div><div>Q</div><div>S</div><div>S</div><div>D</div>
          </div>
          <div class="grid grid-cols-7 gap-0.5">
            ${cellsHtml}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-300 pt-0.5">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block"></span> Dia pedido (${requesterEl ? getFirstAndLastName(requesterEl.name) : 'Pedido'})</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Destroca possível</span>
            <span>${selectedDateISO ? `Escolhido: ${formatDatePT(selectedDateISO)}` : 'Toque num dia verde'}</span>
          </div>
        </div>
      `;
    }

    function buildRequesterResponsesMiniCalHTML(rule, responses, year, monthIndex, highlightedCandId = null) {
      const firstDay = new Date(year, monthIndex, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
      const requesterEl = rule.el1 ? getElementById(rule.el1) : null;
      const reqShiftCode = rule.shiftCode1 || rule.shiftCode || '';
      const reqShiftLabel = reqShiftCode ? getShiftConfig(String(reqShiftCode).split('|')[0]).code : '';

      const responsesByDate = new Map();
      (responses || []).forEach((resp) => {
        if (!resp || !resp.endDate) return;
        if (!responsesByDate.has(resp.endDate)) responsesByDate.set(resp.endDate, []);
        responsesByDate.get(resp.endDate).push(resp);
      });

      let cellsHtml = '';
      for (let i = 0; i < startOffset; i++) {
        cellsHtml += `<div class="h-10"></div>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isSwapDay = Boolean(rule.startDate && dateISO === rule.startDate);
        const dayResponses = responsesByDate.get(dateISO) || [];
        const hasDestroca = dayResponses.length > 0;
        const isHighlighted = hasDestroca && highlightedCandId && dayResponses.some((r) => Number(r.elementId) === Number(highlightedCandId));

        let cls = 'h-10 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-tight px-0.5 transition ';
        let subCls = 'text-slate-400';
        let ownerLabel = '';
        let shiftTag = '';

        if (isSwapDay) {
          cls += 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-amber-200 cursor-default';
          subCls = 'text-slate-950';
          ownerLabel = 'Troca';
          shiftTag = reqShiftLabel;
        } else if (hasDestroca) {
          cls += isHighlighted
            ? 'bg-cyan-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer shadow'
            : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shadow-xs';
          subCls = 'text-slate-950';
          ownerLabel = dayResponses.map((resp) => {
            const cEl = getElementById(resp.elementId);
            if (!cEl) return `El.${resp.elementId}`;
            return formatElementScaleNameOnly(cEl);
          }).join(' / ');
          const rawS2 = String(dayResponses[0].shiftCode2 || '').split('|')[0];
          shiftTag = rawS2 ? getShiftConfig(rawS2).code : '';
        } else {
          cls += 'bg-slate-900/60 text-slate-400 cursor-default';
        }

        const candAttr = hasDestroca ? `data-cand-id="${dayResponses[0].elementId}"` : '';
        const titleAttr = isSwapDay
          ? `Dia pedido por ${requesterEl ? getFirstAndLastName(requesterEl.name) : 'si'} (${reqShiftLabel || 'Troca'})`
          : (hasDestroca ? `Destroca proposta por: ${ownerLabel}${shiftTag ? ' • ' + shiftTag : ''}` : '');

        cellsHtml += `<button type="button" data-date="${dateISO}" ${candAttr} title="${titleAttr.replace(/"/g, '&quot;')}" class="req-resp-cal-day ${cls}">
          <span class="leading-none">${d}${shiftTag ? ` <span class="text-[8px] font-black opacity-90">${shiftTag}</span>` : ''}</span>
          <span class="w-full truncate text-center text-[7.5px] font-black tracking-tight ${subCls}">${ownerLabel || '—'}</span>
        </button>`;
      }

      return `
        <div class="bg-slate-950/90 border border-slate-700 rounded-xl p-2 space-y-1.5">
          <div class="flex items-center justify-between gap-1">
            <button type="button" class="req-cal-prev px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
            <span class="text-[10px] font-extrabold text-white">
              Mini-Calendário • ${MONTH_NAMES[monthIndex]} ${year}
            </span>
            <button type="button" class="req-cal-next px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
            <div>S</div><div>T</div><div>Q</div><div>Q</div><div>S</div><div>S</div><div>D</div>
          </div>
          <div class="grid grid-cols-7 gap-0.5">
            ${cellsHtml}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-300 pt-0.5">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block"></span> Dia pedido (${formatDatePT(rule.startDate)})</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Destroca aceite (com dono)</span>
          </div>
        </div>
      `;
    }

    function openNotificationsModal() {
      const body = document.getElementById('notificationsModalBody');
      const uid = getCurrentUserId();
      const cancelReqsForMe = getPendingCancellationNotificationsForMe();
      const awaitingMe = getPendingSwapsAwaitingMe();
      const allPendingMine = getPendingSwapsRequestedByOrInvolvingMe().filter(
        (r) => !awaitingMe.some((a) => Number(a.id) === Number(r.id))
      );

      const describeRule = (r) => {
        if (r.category === 'normal') {
          const e1 = getElementById(r.el1);
          const e2 = r.el2 ? getElementById(r.el2) : null;
          const c1Formatted = formatShiftCodeAndHoursForUser(r.shiftCode1 || r.shiftCode || '');
          const rawC2 = String(r.shiftCode2 || '').split('|')[0];
          const c2Formatted = rawC2 ? formatShiftCodeAndHoursForUser(rawC2) : '';
          const isOpenDestroca = !r.endDate;
          const targetCount = Array.isArray(r.targetIds) ? r.targetIds.length : 0;
          const el2Label = e2
            ? `${formatElementShortLabel(e2)}${c2Formatted ? ` • ${c2Formatted}` : ''}`
            : (targetCount > 1 ? `${targetCount} elementos elegíveis` : 'A aguardar aceitação');
          const isDoubleReq = isDoubleShiftSwapSelection(r.shiftCode1 || r.shiftCode || '');
          const doubleBadgeText = isDoubleReq ? ' (Os 2 Turnos seguidos)' : '';
          return {
            tipo: (isOpenDestroca ? 'Troca Normal (Sem Destroca)' : 'Troca Normal') + doubleBadgeText,
            resumo: `${e1 ? formatElementShortLabel(e1) : 'El.1'}${c1Formatted ? ` • ${c1Formatted}` : ''} ↔ ${el2Label}`,
            datas: isOpenDestroca
              ? `Troca: ${formatDatePT(r.startDate)} • Destroca: Por definir`
              : (r.startDate === r.endDate
                ? `Data: ${formatDatePT(r.startDate)}`
                : `Troca: ${formatDatePT(r.startDate)} • Destroca: ${formatDatePT(r.endDate)}`)
          };
        }
        const eA = getElementById(r.elA);
        const eB = getElementById(r.elB);
        const eC = getElementById(r.elC);
        return {
          tipo: r.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${r.elevador || '16-00'})`,
          resumo: `A: ${eA ? getFirstAndLastName(eA.name) : 'A'} | B: ${eB ? getFirstAndLastName(eB.name) : 'B'} | C: ${eC ? getFirstAndLastName(eC.name) : 'C'}`,
          datas: `${formatDatePT(r.startDate)} a ${formatDatePT(r.endDate)}`
        };
      };

      const renderApprovalsChips = (r) => {
        const parts = getSwapParticipants(r);
        return parts.map((pid) => {
          const pEl = getElementById(pid);
          const pName = pEl ? getFirstAndLastName(pEl.name) : `El.${pid}`;
          const ok = r.approvals && r.approvals[pid] === true;
          return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${ok ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'}">${ok ? '✓' : '⏳'} ${pName}</span>`;
        }).join(' ');
      };

      const certasAcceptancesForMe = getCertasAcceptanceNotificationsForMe();
      const finalizedForMe = getFinalizedSwapNotificationsForMe();
      const rejectedForMe = getRejectedSwapNotificationsForMe();
      const canShowBrowserPermBtn = Boolean(
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission !== 'granted'
      );
      let html = '';

      if (canShowBrowserPermBtn) {
        html += `
          <div class="bg-sky-950/60 border border-sky-500/40 rounded-2xl p-2.5 flex items-center justify-between gap-2">
            <span class="text-[11px] text-sky-200">Ative alertas pop-up no navegador para avisos imediatos com a app aberta.</span>
            <button type="button" id="btnEnableBrowserNotificationsInModal" class="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[11px] shrink-0 transition">
              🔔 Ativar Pop-ups
            </button>
          </div>
        `;
      }

      if (cancelReqsForMe.length === 0 && rejectedForMe.length === 0 && finalizedForMe.length === 0 && certasAcceptancesForMe.length === 0 && awaitingMe.length === 0 && allPendingMine.length === 0) {
        html += `<p class="text-slate-400 text-center py-6">Não existem pedidos de troca pendentes.</p>`;
      } else {
        if (cancelReqsForMe.length > 0) {
          html += `<div class="space-y-2">
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">Pedidos de Anulação de Troca — Reverte Escala (${cancelReqsForMe.length})</h4>`;
          cancelReqsForMe.forEach((r) => {
            const info = describeRule(r);
            const cr = r.cancellationRequest || {};
            const reqEl = cr.requestedById ? getElementById(cr.requestedById) : null;
            const reqName = reqEl ? formatElementShortLabel(reqEl) : (cr.requestedByAdmin ? 'Administrador' : 'Um elemento');
            html += `
              <div class="bg-rose-950/45 border-2 border-rose-500/70 rounded-2xl p-3 space-y-2 shadow-lg">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-extrabold text-rose-300 text-xs">⚠️ Anular Troca (Reverte Escala) • ${info.tipo}</span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40">A aguardar resposta</span>
                </div>
                <p class="text-xs text-slate-100 leading-relaxed">
                  O elemento <strong>${reqName}</strong> pretende anular a <strong>${info.tipo}</strong> (${info.datas}) e <strong>reverter a escala</strong>. Aceita a anulação?
                </p>
                <div class="text-[11px] text-slate-300">${info.resumo}</div>
                <div class="flex gap-2 pt-1">
                  <button type="button" data-id="${r.id}" class="btn-agree-cancel-swap flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition">
                    ✓ Aceitar Anulação (Reverte Escala)
                  </button>
                  <button type="button" data-id="${r.id}" class="btn-decline-cancel-swap flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-xs transition">
                    ✕ Manter Troca
                  </button>
                </div>
              </div>
            `;
          });
          html += `</div>`;
        }
        if (certasAcceptancesForMe.length > 0) {
          html += `<div class="space-y-2">
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">Aceitações em Trocas Certas (${certasAcceptancesForMe.length})</h4>`;
          certasAcceptancesForMe.forEach((r) => {
            const info = describeRule(r);
            const accItems = (r.certasAcceptances || []).filter((acc) => {
              if (!acc || Number(acc.acceptedById) === Number(uid)) return false;
              const dismissedBy = Array.isArray(acc.dismissedBy) ? acc.dismissedBy.map(Number) : [];
              return !dismissedBy.includes(Number(uid));
            });
            const accNames = accItems.map((acc) => {
              const aEl = getElementById(acc.acceptedById);
              return aEl ? formatElementShortLabel(aEl) : `Elemento ${acc.acceptedById}`;
            }).join(' e ');
            const parts = getSwapParticipants(r);
            const missingNames = parts
              .filter((pid) => !(r.approvals && r.approvals[pid] === true))
              .map((pid) => {
                const mEl = getElementById(pid);
                return mEl ? getFirstAndLastName(mEl.name) : `El.${pid}`;
              });

            html += `
              <div class="bg-sky-950/50 border border-sky-500/60 rounded-2xl p-3 space-y-2 shadow">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-extrabold text-sky-300 text-xs">🔔 Aceitação Registada • ${info.tipo}</span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">⏳ Pendente</span>
                </div>
                <p class="text-xs text-slate-200 leading-relaxed">
                  <strong>${accNames}</strong> aceitou a <strong>${info.tipo}</strong> (${info.datas}).
                  ${missingNames.length > 0 ? `Falta ainda confirmar: <strong>${missingNames.join(', ')}</strong>.` : ''}
                </p>
                <div class="text-[11px] text-slate-300">${info.resumo}</div>
                <div class="flex flex-wrap gap-1 pt-0.5">${renderApprovalsChips(r)}</div>
                <button type="button" data-id="${r.id}" class="btn-dismiss-certa-acc-notif w-full py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs transition">
                  ✓ Tomar Conhecimento
                </button>
              </div>
            `;
          });
          html += `</div>`;
        }

        if (rejectedForMe.length > 0) {
          html += `<div class="space-y-2">
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">Pedidos de Troca Recusados (${rejectedForMe.length})</h4>`;
          rejectedForMe.forEach((r) => {
            const activeRejList = (r.rejectionNotifications || []).filter(
              (n) => n && Number(n.recipientId) === Number(uid) && !n.dismissed
            );
            activeRejList.forEach((n) => {
              const rejEl = getElementById(n.rejectedById);
              const rejName = rejEl ? formatElementShortLabel(rejEl) : 'O colega';
              const visualStart = toVisualDestrocaDateForT0Minus1(n.startDate || r.startDate, n.shiftCode1 || r.shiftCode1 || '');
              const shift1Text = formatShiftSiglaAndLabel(n.shiftCode1 || r.shiftCode1 || r.shiftCode || '');
              const hasDestroca = Boolean(n.endDate && n.shiftCode2);
              const visualEnd = hasDestroca ? toVisualDestrocaDateForT0Minus1(n.endDate, n.shiftCode2) : '';
              const shift2Text = hasDestroca ? formatShiftSiglaAndLabel(n.shiftCode2) : '';

              html += `
                <div class="bg-rose-950/50 border-2 border-rose-500/70 rounded-2xl p-3 space-y-2.5 shadow-lg">
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 font-extrabold text-rose-300 text-xs">
                      <span>❌</span><span>Pedido de Troca Normal Recusado</span>
                    </span>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40">Revertido</span>
                  </div>

                  <p class="text-xs text-slate-100 leading-relaxed bg-slate-900/70 border border-slate-800 rounded-xl p-2.5">
                    O colega <strong>${rejName}</strong> recusou o seu pedido de troca do dia <strong>${formatDatePT(visualStart)}</strong>${shift1Text ? ` (${shift1Text})` : ''}${hasDestroca ? ` com destroca em <strong>${formatDatePT(visualEnd)}</strong> (${shift2Text})` : ''}. O estado pendente foi revertido no Calendário.
                  </p>

                  <button type="button" data-id="${r.id}" data-rej-id="${n.id || ''}" class="btn-dismiss-rejected-notif w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs transition shadow">
                    ✓ Tomar Conhecimento e Fechar Aviso
                  </button>
                </div>
              `;
            });
          });
          html += `</div>`;
        }

        if (finalizedForMe.length > 0) {
          html += `<div class="space-y-2">
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">Trocas Oficializadas (${finalizedForMe.length})</h4>`;
          finalizedForMe.forEach((r) => {
            if (r.category === 'certas') {
              const info = describeRule(r);
              const shiftsList = Array.isArray(r.certasShiftsSummary) && r.certasShiftsSummary.length > 0
                ? r.certasShiftsSummary
                : buildCertasShiftsSummaryList(r);
              const shiftsHtml = shiftsList.map((s) => `<li>${s}</li>`).join('');
              html += `
                <div class="bg-emerald-950/50 border-2 border-emerald-500/70 rounded-2xl p-3 space-y-2.5 shadow-lg">
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 font-extrabold text-emerald-300 text-xs">
                      <span>✅</span><span>${info.tipo} Oficializada</span>
                    </span>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">Autorizada</span>
                  </div>
                  <div class="bg-slate-950/85 border border-slate-700/80 rounded-xl p-2.5 space-y-1 text-xs text-slate-200">
                    <div><span class="text-slate-400">Tipo de Troca:</span> <strong class="text-amber-300">${info.tipo}</strong></div>
                    <div><span class="text-slate-400">Datas:</span> <strong class="text-white">${info.datas}</strong></div>
                    <div><span class="text-slate-400">Elementos:</span> <strong class="text-white">${info.resumo}</strong></div>
                    ${shiftsHtml ? `<div class="pt-1"><span class="text-slate-400">Turnos:</span><ul class="list-disc list-inside text-[11px] text-emerald-200 mt-0.5">${shiftsHtml}</ul></div>` : ''}
                  </div>
                  <p class="text-xs text-slate-200 leading-relaxed">
                    Todos os 3 elementos aceitaram. A <strong>${info.tipo}</strong> ficou oficializada/autorizada no Calendário.
                  </p>
                  <button type="button" data-id="${r.id}" class="btn-dismiss-finalized-notif w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition shadow">
                    ✓ Tomar Conhecimento e Fechar Aviso
                  </button>
                </div>
              `;
              return;
            }
            const notif = r.finalConfirmationNotification;
            const reqEl = getElementById(notif.requesterId || r.el1);
            const reqFirstLast = reqEl ? getFirstAndLastName(reqEl.name) : 'O colega';
            const reqScaleTag = reqEl && reqEl.scaleNum ? ` [${reqEl.scaleNum}]` : '';
            const recipEl = getElementById(notif.recipientId || r.el2 || uid);
            const recipFirstLast = recipEl ? getFirstAndLastName(recipEl.name) : 'O colega';

            const visualStart = toVisualDestrocaDateForT0Minus1(notif.startDate, notif.shiftCode1);
            const shift1Text = formatShiftSiglaAndLabel(notif.shiftCode1);

            const hasDestroca = Boolean(notif.endDate && notif.shiftCode2);
            const visualEnd = hasDestroca ? toVisualDestrocaDateForT0Minus1(notif.endDate, notif.shiftCode2) : '';
            const shift2Text = hasDestroca ? formatShiftSiglaAndLabel(notif.shiftCode2) : '';

            const formalMessage = hasDestroca
              ? `<strong>${reqFirstLast}</strong>${reqScaleTag} aceitou a sua destroca. Fica efetivada a troca do dia <strong>${formatDatePT(visualStart)}</strong>, com o turno <strong>${shift1Text}</strong>, pelo dia <strong>${formatDatePT(visualEnd)}</strong>, com o turno <strong>${shift2Text}</strong>, passando esta troca a ser oficializada no Calendário.`
              : `<strong>${reqFirstLast}</strong>${reqScaleTag} aceitou definitivamente a sua troca do dia <strong>${formatDatePT(visualStart)}</strong>, com o turno <strong>${shift1Text}</strong> (sem destroca associada), passando esta troca a ser oficializada no Calendário.`;

            html += `
              <div class="bg-emerald-950/50 border-2 border-emerald-500/70 rounded-2xl p-3 space-y-2.5 shadow-lg">
                <div class="flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-1.5 font-extrabold text-emerald-300 text-xs">
                    <span>✅</span><span>Troca Oficializada no Calendário</span>
                  </span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">Autorizada</span>
                </div>

                <div class="grid grid-cols-1 ${hasDestroca ? 'sm:grid-cols-2' : ''} gap-2">
                  <div class="bg-slate-950/85 border border-slate-700/80 rounded-xl p-2 space-y-0.5">
                    <div class="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">🔄 Dia da Troca</div>
                    <div class="text-xs font-extrabold text-white">${formatDatePT(visualStart)}</div>
                    <div class="text-[11px] font-semibold text-amber-300">${shift1Text}</div>
                    <div class="text-[10px] text-slate-300 pt-0.5">Troca pedida por <strong class="text-white">${reqFirstLast}</strong></div>
                  </div>
                  ${hasDestroca ? `
                    <div class="bg-slate-950/85 border border-slate-700/80 rounded-xl p-2 space-y-0.5">
                      <div class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">🔁 Dia da Destroca</div>
                      <div class="text-xs font-extrabold text-white">${formatDatePT(visualEnd)}</div>
                      <div class="text-[11px] font-semibold text-amber-300">${shift2Text}</div>
                      <div class="text-[10px] text-slate-300 pt-0.5">Destroca pedida por <strong class="text-white">${recipFirstLast}</strong></div>
                    </div>
                  ` : ''}
                </div>

                <p class="text-xs text-slate-200 leading-relaxed bg-slate-900/70 border border-slate-800 rounded-xl p-2.5">
                  ${formalMessage}
                </p>

                <button type="button" data-id="${r.id}" class="btn-dismiss-finalized-notif w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition shadow">
                  ✓ Tomar Conhecimento e Fechar Aviso
                </button>
              </div>
            `;
          });
          html += `</div>`;
        }

        if (awaitingMe.length > 0) {
          html += `<div class="space-y-2">
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">A aguardar a sua decisão (${awaitingMe.length})</h4>`;
          awaitingMe.forEach((r) => {
            const requesterResponses = getAcceptedBroadcastResponsesForRequester(r, uid);
            const isRequesterChoosing = requesterResponses.length > 0 && Number(r.el1) === Number(uid);

            if (isRequesterChoosing) {
              const reqShiftDesc = formatShiftCodeAndHoursForUser(r.shiftCode1 || r.shiftCode || '');
              const acceptedIdsSet = new Set(requesterResponses.map((resp) => Number(resp.elementId)));
              const allTargets = Array.isArray(r.targetIds)
                ? r.targetIds.map(Number).filter((tid) => tid > 0 && tid !== Number(r.el1))
                : [];
              const pendingTargetIds = allTargets.filter((tid) => !acceptedIdsSet.has(tid));
              const firstRespWithDate = requesterResponses.find((resp) => resp.endDate);
              const calRefDateObj = parseDateISO((firstRespWithDate && firstRespWithDate.endDate) || r.startDate || formatDateISO(new Date()));

              const choicesHtml = requesterResponses.map((resp) => {
                const candEl = getElementById(resp.elementId);
                const candName = candEl ? getFirstAndLastName(candEl.name) : `Elemento ${resp.elementId}`;
                const candScale = candEl && candEl.scaleNum ? `[${candEl.scaleNum}] ` : '';
                const rawShift2 = String(resp.shiftCode2 || '').split('|')[0];
                const shift2Desc = rawShift2 ? formatShiftCodeAndHoursForUser(rawShift2) : 'Sem turno definido';
                const destrocaStr = resp.endDate ? formatDatePT(resp.endDate) : 'Por definir';
                return `
                  <div data-cand-card="${resp.elementId}" class="req-cand-card bg-slate-950/90 border border-emerald-500/40 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition">
                    <div class="space-y-0.5 text-[11px]">
                      <div class="font-extrabold text-emerald-300">✓ ${candScale}${candName}</div>
                      <div class="text-slate-300">Dia da Destroca: <strong class="text-white">${destrocaStr}</strong></div>
                      <div class="text-slate-300">Turno da Destroca: <strong class="text-amber-300">${shift2Desc}</strong></div>
                    </div>
                    <button type="button" data-id="${r.id}" data-cand-id="${resp.elementId}"
                      class="btn-finalize-broadcast-swap px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition shrink-0 shadow">
                      ✓ Aceitar Troca definitivamente
                    </button>
                  </div>
                `;
              }).join('');

              const missingChipsHtml = pendingTargetIds.length > 0
                ? pendingTargetIds.map((tid) => {
                    const mEl = getElementById(tid);
                    const mScale = mEl && mEl.scaleNum ? `[${mEl.scaleNum}] ` : '';
                    const mName = mEl ? getFirstAndLastName(mEl.name) : `Elemento ${tid}`;
                    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">⏳ ${mScale}${mName}</span>`;
                  }).join(' ')
                : `<span class="text-[11px] text-emerald-300 font-semibold">Todos os destinatários já responderam.</span>`;

              html += `
                <div class="bg-slate-800/90 border border-emerald-500/60 rounded-2xl p-3 space-y-2" data-notif-card-id="${r.id}" data-requester-choosing="1">
                  <div class="flex flex-wrap items-center justify-between gap-1.5">
                    <span class="font-extrabold text-emerald-300 text-xs">Estado da Troca (${requesterResponses.length}/${allTargets.length || requesterResponses.length} aceitaram)</span>
                    <span class="text-[10px] text-slate-300">Dia da Troca: <strong class="text-white">${formatDatePT(r.startDate)}</strong>${reqShiftDesc ? ` • <strong class="text-amber-300">${reqShiftDesc}</strong>` : ''}</span>
                  </div>

                  <div class="req-resp-cal-wrap" data-cal-year="${calRefDateObj.getFullYear()}" data-cal-month="${calRefDateObj.getMonth()}">
                    <div class="req-resp-mini-cal-container"></div>
                  </div>

                  <div class="space-y-1">
                    <div class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">Já aceitaram (${requesterResponses.length}):</div>
                    <div class="space-y-1.5">${choicesHtml}</div>
                  </div>

                  <div class="space-y-1 pt-0.5 border-t border-slate-700/70">
                    <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Faltam aceitar (${pendingTargetIds.length}):</div>
                    <div class="flex flex-wrap gap-1">${missingChipsHtml}</div>
                  </div>

                  <div class="flex gap-2 pt-1">
                    <button type="button" data-id="${r.id}" class="btn-reject-swap flex-1 py-1.5 rounded-xl bg-rose-950/90 hover:bg-rose-900 border border-rose-700/60 text-rose-200 font-bold text-xs transition">
                      ✕ Cancelar Pedido de Troca
                    </button>
                  </div>
                </div>
              `;
              return;
            }

            const reqEl = getElementById(r.requestedBy || r.el1);
            const reqName = reqEl ? formatElementShortLabel(reqEl) : 'Colega';
            const reqShiftDesc = r.category === 'normal'
              ? formatShiftCodeAndHoursForUser(r.shiftCode1 || r.shiftCode || '')
              : '';
            const isDoubleIncoming = r.category === 'normal' && isDoubleShiftSwapSelection(r.shiftCode1 || r.shiftCode || '');
            const info = describeRule(r);
            const isOpenDestroca = r.category === 'normal' && !r.endDate;
            const baseDateObj = parseDateISO(r.startDate || formatDateISO(new Date()));
            html += `
              <div class="bg-slate-800/90 border border-amber-500/50 rounded-2xl p-3 space-y-2" data-notif-card-id="${r.id}">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <span class="font-extrabold text-amber-300 text-xs">${info.tipo}</span>
                  <span class="text-[10px] text-slate-300">
                    Pedido por: <strong class="text-white">${reqName}</strong>${reqShiftDesc ? ` • <strong class="text-amber-300">${reqShiftDesc}</strong>` : ''}
                  </span>
                </div>
                ${isDoubleIncoming ? `
                  <div class="text-[11px] text-amber-100 bg-amber-500/20 border border-amber-400/50 rounded-xl px-2.5 py-1.5 font-semibold">
                    🔄 <strong>${reqName}</strong> está a pedir os <strong>dois Turnos seguidos</strong> (${reqShiftDesc}) neste dia. Na destroca, escolha um dia verde em que tenha os mesmos 2 turnos no mesmo dia e em que ${reqName} esteja de Folga.
                  </div>
                ` : ''}
                <div class="text-xs text-white font-semibold">${info.resumo}</div>
                <div class="text-[11px] text-slate-300">${info.datas}</div>
                ${isOpenDestroca ? `
                  <div class="bg-slate-900/80 border border-slate-700 rounded-xl p-2 space-y-1.5"
                    data-cal-year="${baseDateObj.getFullYear()}" data-cal-month="${baseDateObj.getMonth()}">
                    <div class="flex items-center justify-between gap-2">
                      <label class="text-[10px] font-semibold text-sky-300">Data de Destroca (opcional ao aceitar):</label>
                      <button type="button" data-id="${r.id}" class="btn-toggle-mini-cal px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-emerald-300">
                        📅 Ocultar Calendário
                      </button>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input type="date" data-id="${r.id}" class="notif-destroca-date bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white" />
                      <select data-id="${r.id}" class="notif-destroca-shift bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white">
                        <option value="">Sem destroca / definir depois</option>
                      </select>
                    </div>
                    <div class="notif-mini-cal-container"></div>
                  </div>
                ` : ''}
                <div class="flex flex-wrap gap-1 pt-0.5">${renderApprovalsChips(r)}</div>
                <div class="flex gap-2 pt-1.5">
                  <button type="button" data-id="${r.id}" class="btn-approve-swap flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition">
                    ✓ Aceitar Troca
                  </button>
                  <button type="button" data-id="${r.id}" class="btn-reject-swap flex-1 py-2 rounded-xl bg-rose-950/90 hover:bg-rose-900 border border-rose-700/60 text-rose-200 font-bold text-xs transition">
                    ✕ Recusar
                  </button>
                </div>
              </div>
            `;
          });
          html += `</div>`;
        }

        if (allPendingMine.length > 0) {
          html += `<div class="space-y-2 pt-1">
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">Pedidos em espera de outros elementos (${allPendingMine.length})</h4>`;
          allPendingMine.forEach((r) => {
            const info = describeRule(r);
            const canCancelOwn = Number(r.el1) === uid || Number(r.requestedBy) === uid;
            const myAcceptedEntry = (r.category === 'normal' && Array.isArray(r.acceptedBy))
              ? r.acceptedBy.find((item) => Number(item.elementId) === Number(uid))
              : null;
            const canEditMyDestroca = Boolean(
              r.category === 'normal' &&
              r.status === 'pending' &&
              Number(r.el1) !== Number(uid) &&
              (myAcceptedEntry || (Number(r.el2) === Number(uid) && r.approvals && r.approvals[uid] === true))
            );
            const currentMyDestrocaDate = myAcceptedEntry
              ? (myAcceptedEntry.endDate || '')
              : (r.endDate || '');
            const currentMyDestrocaShift = myAcceptedEntry
              ? (myAcceptedEntry.shiftCode2 || '')
              : (r.shiftCode2 || '');
            const visualMyDestrocaDate = toVisualDestrocaDateForT0Minus1(currentMyDestrocaDate, currentMyDestrocaShift);
            const editCalRefObj = parseDateISO(visualMyDestrocaDate || currentMyDestrocaDate || r.startDate || formatDateISO(new Date()));
            const currentMyDestrocaShiftClean = String(currentMyDestrocaShift || '').split('|')[0];
            const currentMyDestrocaDesc = currentMyDestrocaDate
              ? `${formatDatePT(visualMyDestrocaDate || currentMyDestrocaDate)}${currentMyDestrocaShiftClean ? ' (' + formatShiftCodeAndHoursForUser(currentMyDestrocaShiftClean) + ')' : ''}`
              : 'Sem destroca definida';

            html += `
              <div class="bg-slate-800/70 border border-slate-700 rounded-2xl p-3 space-y-1.5" data-pending-mine-id="${r.id}">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-sky-300 text-xs">${info.tipo}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">⏳ Por autorizar</span>
                </div>
                <div class="text-xs text-white font-semibold">${info.resumo}</div>
                <div class="text-[11px] text-slate-300">${info.datas}</div>
                ${canEditMyDestroca ? `
                  <div class="bg-slate-900/85 border border-sky-500/40 rounded-xl p-2 space-y-1.5"
                    data-cal-year="${editCalRefObj.getFullYear()}" data-cal-month="${editCalRefObj.getMonth()}">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[10px] font-semibold text-sky-300">A sua destroca proposta: <strong class="text-white">${currentMyDestrocaDesc}</strong></span>
                      <button type="button" data-id="${r.id}" class="btn-toggle-edit-my-destroca px-2 py-0.5 rounded bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/40 text-[10px] font-bold text-sky-200">
                        ✏️ Editar Data Destroca
                      </button>
                    </div>
                    <div class="edit-my-destroca-panel hidden space-y-1.5 pt-1 border-t border-slate-800">
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <input type="date" data-id="${r.id}" value="${visualMyDestrocaDate}" class="edit-destroca-date bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white" />
                        <select data-id="${r.id}" data-initial-shift="${currentMyDestrocaShift}" class="edit-destroca-shift bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white">
                          <option value="">Sem destroca / definir depois</option>
                        </select>
                      </div>
                      <div class="edit-mini-cal-container"></div>
                      <button type="button" data-id="${r.id}" class="btn-save-edited-destroca w-full py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[11px] transition">
                        💾 Guardar Alteração da Destroca
                      </button>
                      <div class="flex gap-1.5 pt-0.5">
                        <button type="button" data-id="${r.id}" class="btn-revert-to-pending flex-1 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-[11px] transition">
                          ↩️ Reverter p/ Pendente
                        </button>
                        <button type="button" data-id="${r.id}" class="btn-reject-swap flex-1 py-1.5 rounded-xl bg-rose-950/90 hover:bg-rose-900 border border-rose-700/60 text-rose-200 font-bold text-[11px] transition">
                          ✕ Recusar
                        </button>
                      </div>
                    </div>
                  </div>
                ` : ''}
                <div class="flex flex-wrap gap-1 pt-0.5">${renderApprovalsChips(r)}</div>
                ${(isAdmin() || canCancelOwn) ? `
                  <div class="flex gap-2 pt-1">
                    ${isAdmin() && !r.isBroadcast ? `
                      <button type="button" data-id="${r.id}" class="btn-admin-force-approve flex-1 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px]">
                        ✓ Autorizar (Admin)
                      </button>
                    ` : ''}
                    <button type="button" data-id="${r.id}" class="btn-reject-swap ${isAdmin() && !r.isBroadcast ? 'px-3' : 'flex-1'} py-1.5 rounded-xl bg-rose-950/90 hover:bg-rose-900 text-rose-200 font-bold text-[11px]">
                      ✕ Cancelar Pedido
                    </button>
                  </div>
                ` : ''}
              </div>
            `;
          });
          html += `</div>`;
        }
      }

      body.innerHTML = html;

      body.querySelectorAll('.btn-agree-cancel-swap').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === id);
          if (!rule) return;
          const res = initiateOrAgreeSwapCancellation(rule, uid);
          if (res.action === 'delete_now') {
            const ruleSnapshot = JSON.parse(JSON.stringify(rule));
            if (typeof window.recordDeletedEntity === 'function') window.recordDeletedEntity('swap', id);
            appState.swapRules = appState.swapRules.filter((r) => Number(r.id) !== id);
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
            dispatchImmediateSwapEmailNotification(ruleSnapshot, 'cancelled');
            updateNotificationsBadge(false);
            renderActiveView();
            openNotificationsModal();
            showToast('Anulação aceite! A troca foi apagada e a escala revertida.');
          } else {
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
            updateNotificationsBadge(false);
            renderActiveView();
            openNotificationsModal();
            showToast('A sua concordância foi registada. Aguarda resposta dos restantes elementos.');
          }
        });
      });

      body.querySelectorAll('.btn-decline-cancel-swap').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === id);
          if (!rule) return;
          declineSwapCancellation(rule, uid);
          saveState();
          if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          updateNotificationsBadge(false);
          renderActiveView();
          openNotificationsModal();
          showToast('Pedido de anulação recusado. A troca mantém-se ativa.');
        });
      });

      const syncDestrocaShiftsForRule = (rule, dDestroca, shiftSel) => {
        if (!rule || !shiftSel) return;
        if (!dDestroca) {
          shiftSel.innerHTML = `<option value="">Sem destroca / definir depois</option>`;
          return;
        }
        const validOptions = getVisualPaybackCandidateOptions(rule.el1, uid, rule.startDate, dDestroca, rule.shiftCode1 || rule.shiftCode || '');
        if (validOptions.length === 0) {
          shiftSel.innerHTML = `<option value="">Sem turno compatível nesta data</option>`;
          return;
        }
        shiftSel.innerHTML = validOptions.map((opt) => {
          const isSameDay = rule.startDate === opt.realDateISO;
          const descShift = formatShiftCodeAndHoursForUser(opt.code);
          return `<option value="${opt.code}|${isSameDay ? 'TROCA' : 'DESTROCA'}">${descShift}</option>`;
        }).join('');
      };

      const bindPaybackCalendarEvents = (calContainer, wrapEl, rule, yr, mo, selectedISO, dateSelector, shiftSelector, rerenderFn) => {
        calContainer.querySelector('.mini-cal-prev')?.addEventListener('click', () => {
          const prevD = new Date(yr, mo - 1, 1);
          wrapEl.dataset.calYear = String(prevD.getFullYear());
          wrapEl.dataset.calMonth = String(prevD.getMonth());
          rerenderFn(wrapEl, rule, selectedISO);
        });

        calContainer.querySelector('.mini-cal-next')?.addEventListener('click', () => {
          const nextD = new Date(yr, mo + 1, 1);
          wrapEl.dataset.calYear = String(nextD.getFullYear());
          wrapEl.dataset.calMonth = String(nextD.getMonth());
          rerenderFn(wrapEl, rule, selectedISO);
        });

        calContainer.querySelectorAll('.mini-payback-day').forEach((dayBtn) => {
          if (dayBtn.dataset.canPay !== '1') return;
          dayBtn.addEventListener('click', () => {
            const pickedISO = dayBtn.dataset.date;
            const dateInp = wrapEl.querySelector(dateSelector);
            const shiftSel = wrapEl.querySelector(shiftSelector);
            if (dateInp) dateInp.value = pickedISO;
            syncDestrocaShiftsForRule(rule, pickedISO, shiftSel);
            rerenderFn(wrapEl, rule, pickedISO);
          });
        });
      };

      const renderMiniCalInsideWrap = (wrapEl, rule, selectedISO) => {
        if (!wrapEl || !rule) return;
        const yr = Number(wrapEl.dataset.calYear);
        const mo = Number(wrapEl.dataset.calMonth);
        const calContainer = wrapEl.querySelector('.notif-mini-cal-container');
        if (!calContainer) return;

        calContainer.innerHTML = buildMiniPaybackCalendarHTML(rule, uid, yr, mo, selectedISO);

        bindPaybackCalendarEvents(calContainer, wrapEl, rule, yr, mo, selectedISO, '.notif-destroca-date', '.notif-destroca-shift', renderMiniCalInsideWrap);
      };

      body.querySelectorAll('.btn-toggle-mini-cal').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          const dateInp = body.querySelector(`.notif-destroca-date[data-id="${ruleId}"]`);
          const wrapEl = dateInp ? dateInp.closest('[data-cal-year]') : null;
          const calContainer = wrapEl ? wrapEl.querySelector('.notif-mini-cal-container') : null;
          if (!rule || !wrapEl || !calContainer) return;

          calContainer.classList.toggle('hidden');
          const isHidden = calContainer.classList.contains('hidden');
          btn.textContent = isHidden ? '📅 Ver Calendário (Verde)' : '📅 Ocultar Calendário';
          if (!isHidden) {
            if (dateInp && dateInp.value) {
              const dt = parseDateISO(dateInp.value);
              wrapEl.dataset.calYear = String(dt.getFullYear());
              wrapEl.dataset.calMonth = String(dt.getMonth());
            }
            renderMiniCalInsideWrap(wrapEl, rule, dateInp ? dateInp.value : '');
          }
        });
      });

      const renderRequesterRespCalInsideCard = (cardEl, rule, highlightedCandId = null) => {
        const wrapEl = cardEl.querySelector('.req-resp-cal-wrap');
        const calContainer = wrapEl ? wrapEl.querySelector('.req-resp-mini-cal-container') : null;
        if (!wrapEl || !calContainer || !rule) return;
        const yr = Number(wrapEl.dataset.calYear);
        const mo = Number(wrapEl.dataset.calMonth);
        const responses = getAcceptedBroadcastResponsesForRequester(rule, uid);
        calContainer.innerHTML = buildRequesterResponsesMiniCalHTML(rule, responses, yr, mo, highlightedCandId);

        calContainer.querySelector('.req-cal-prev')?.addEventListener('click', () => {
          const prevD = new Date(yr, mo - 1, 1);
          wrapEl.dataset.calYear = String(prevD.getFullYear());
          wrapEl.dataset.calMonth = String(prevD.getMonth());
          renderRequesterRespCalInsideCard(cardEl, rule, highlightedCandId);
        });

        calContainer.querySelector('.req-cal-next')?.addEventListener('click', () => {
          const nextD = new Date(yr, mo + 1, 1);
          wrapEl.dataset.calYear = String(nextD.getFullYear());
          wrapEl.dataset.calMonth = String(nextD.getMonth());
          renderRequesterRespCalInsideCard(cardEl, rule, highlightedCandId);
        });

        calContainer.querySelectorAll('.req-resp-cal-day[data-cand-id]').forEach((dayBtn) => {
          dayBtn.addEventListener('click', () => {
            const cid = Number(dayBtn.dataset.candId);
            cardEl.querySelectorAll('.req-cand-card').forEach((c) => {
              c.classList.remove('ring-2', 'ring-cyan-400');
            });
            const targetCard = cardEl.querySelector(`.req-cand-card[data-cand-card="${cid}"]`);
            if (targetCard) {
              targetCard.classList.add('ring-2', 'ring-cyan-400');
              targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
            renderRequesterRespCalInsideCard(cardEl, rule, cid);
          });
        });
      };

      body.querySelectorAll('[data-notif-card-id]').forEach((cardEl) => {
        const ruleId = Number(cardEl.dataset.notifCardId);
        const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
        if (!rule) return;
        if (cardEl.dataset.requesterChoosing === '1') {
          renderRequesterRespCalInsideCard(cardEl, rule, null);
          return;
        }
        const wrapEl = cardEl.querySelector('[data-cal-year]');
        const calContainer = wrapEl ? wrapEl.querySelector('.notif-mini-cal-container') : null;
        if (wrapEl && calContainer && !calContainer.classList.contains('hidden')) {
          renderMiniCalInsideWrap(wrapEl, rule, '');
        }
      });

      const renderEditDestrocaMiniCal = (wrapEl, rule, selectedISO) => {
        if (!wrapEl || !rule) return;
        const yr = Number(wrapEl.dataset.calYear);
        const mo = Number(wrapEl.dataset.calMonth);
        const calContainer = wrapEl.querySelector('.edit-mini-cal-container');
        if (!calContainer) return;

        calContainer.innerHTML = buildMiniPaybackCalendarHTML(rule, uid, yr, mo, selectedISO);

        bindPaybackCalendarEvents(calContainer, wrapEl, rule, yr, mo, selectedISO, '.edit-destroca-date', '.edit-destroca-shift', renderEditDestrocaMiniCal);
      };

      body.querySelectorAll('.btn-toggle-edit-my-destroca').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          const wrapEl = btn.closest('[data-cal-year]');
          const panel = wrapEl ? wrapEl.querySelector('.edit-my-destroca-panel') : null;
          if (!rule || !wrapEl || !panel) return;

          panel.classList.toggle('hidden');
          const isOpen = !panel.classList.contains('hidden');
          btn.textContent = isOpen ? '✕ Fechar Edição' : '✏️ Editar Data Destroca';
          if (isOpen) {
            const dateInp = panel.querySelector('.edit-destroca-date');
            const shiftSel = panel.querySelector('.edit-destroca-shift');
            const curDate = dateInp ? dateInp.value : '';
            syncDestrocaShiftsForRule(rule, curDate, shiftSel);
            const initShift = shiftSel ? shiftSel.dataset.initialShift : '';
            if (shiftSel && initShift && Array.from(shiftSel.options).some((o) => o.value === initShift)) {
              shiftSel.value = initShift;
            }
            if (curDate) {
              const dt = parseDateISO(curDate);
              wrapEl.dataset.calYear = String(dt.getFullYear());
              wrapEl.dataset.calMonth = String(dt.getMonth());
            }
            renderEditDestrocaMiniCal(wrapEl, rule, curDate);
          }
        });
      });

      body.querySelectorAll('.edit-destroca-date').forEach((inp) => {
        inp.addEventListener('change', () => {
          const ruleId = Number(inp.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          const wrapEl = inp.closest('[data-cal-year]');
          const shiftSel = wrapEl ? wrapEl.querySelector('.edit-destroca-shift') : null;
          if (!rule || !wrapEl || !shiftSel) return;
          const dDestroca = inp.value;
          syncDestrocaShiftsForRule(rule, dDestroca, shiftSel);
          if (dDestroca) {
            const dt = parseDateISO(dDestroca);
            wrapEl.dataset.calYear = String(dt.getFullYear());
            wrapEl.dataset.calMonth = String(dt.getMonth());
          }
          renderEditDestrocaMiniCal(wrapEl, rule, dDestroca);
        });
      });

      body.querySelectorAll('.btn-save-edited-destroca').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (!rule || rule.status !== 'pending') {
            showToast('Esta troca já foi oficializada e não pode ser editada.');
            return;
          }
          const wrapEl = btn.closest('[data-cal-year]');
          const dateInp = wrapEl ? wrapEl.querySelector('.edit-destroca-date') : null;
          const shiftSel = wrapEl ? wrapEl.querySelector('.edit-destroca-shift') : null;
          const rawVisualDestroca = dateInp ? dateInp.value : '';
          const newShift2 = shiftSel ? shiftSel.value : '';
          const newDestroca = fromVisualDestrocaDateForT0Minus1(rawVisualDestroca, newShift2);

          if (newDestroca && !newShift2) {
            showToast('Selecione um turno compatível na nova Data de Destroca ou deixe a data vazia.');
            return;
          }
          if (newDestroca && newShift2) {
            const cleanShift2 = String(newShift2).split('|')[0].trim().toUpperCase();
            if (!canElementCoverShiftOnDate(rule.el1, cleanShift2, newDestroca)) {
              showToast(`O elemento que pediu a troca não cumpre os critérios na Data da Destroca (${formatDatePT(newDestroca)}).`);
              return;
            }
          }

          if (!Array.isArray(rule.acceptedBy)) rule.acceptedBy = [];
          const existingIdx = rule.acceptedBy.findIndex((item) => Number(item.elementId) === Number(uid));
          if (existingIdx !== -1) {
            rule.acceptedBy[existingIdx].endDate = newDestroca || '';
            rule.acceptedBy[existingIdx].shiftCode2 = newShift2 || '';
            rule.acceptedBy[existingIdx].updatedAt = new Date().toISOString();
          } else {
            rule.acceptedBy.push({
              elementId: uid,
              endDate: newDestroca || '',
              shiftCode2: newShift2 || '',
              acceptedAt: new Date().toISOString()
            });
          }

          if (Number(rule.el2) === Number(uid) && (!Array.isArray(rule.targetIds) || rule.targetIds.length <= 1)) {
            rule.el2 = uid;
            rule.targetIds = [uid];
            rule.isBroadcast = true;
            rule.endDate = newDestroca || '';
            rule.shiftCode2 = newShift2 || '';
          }

          saveState();
          if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          updateNotificationsBadge(false);
          renderActiveView();
          openNotificationsModal();
          showToast(newDestroca
            ? `Data da destroca atualizada para ${formatDatePT(newDestroca)}!`
            : 'Data da destroca removida (mantém-se em + Pend.).');
        });
      });

      body.querySelectorAll('.btn-revert-to-pending').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (!rule || rule.status !== 'pending') return;

          if (Array.isArray(rule.acceptedBy)) {
            rule.acceptedBy = rule.acceptedBy.filter((item) => Number(item.elementId) !== Number(uid));
          }
          if (!rule.approvals || typeof rule.approvals !== 'object') rule.approvals = {};
          rule.approvals[uid] = false;

          if (Number(rule.el2) === Number(uid) && (!Array.isArray(rule.targetIds) || rule.targetIds.length <= 1)) {
            rule.endDate = '';
            rule.shiftCode2 = '';
            rule.isBroadcast = true;
            rule.targetIds = [uid];
          }

          saveState();
          if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          updateNotificationsBadge(false);
          renderActiveView();
          openNotificationsModal();
          showToast('Aceitação revertida para pendente (como não respondida).');
        });
      });

      body.querySelectorAll('.notif-destroca-date').forEach((inp) => {
        inp.addEventListener('change', () => {
          const ruleId = Number(inp.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          const shiftSel = body.querySelector(`.notif-destroca-shift[data-id="${ruleId}"]`);
          const wrapEl = inp.closest('[data-cal-year]');
          if (!rule || !shiftSel) return;
          const dDestroca = inp.value;
          syncDestrocaShiftsForRule(rule, dDestroca, shiftSel);
          if (wrapEl && !wrapEl.querySelector('.notif-mini-cal-container')?.classList.contains('hidden')) {
            if (dDestroca) {
              const dt = parseDateISO(dDestroca);
              wrapEl.dataset.calYear = String(dt.getFullYear());
              wrapEl.dataset.calMonth = String(dt.getMonth());
            }
            renderMiniCalInsideWrap(wrapEl, rule, dDestroca);
          }
        });
      });

      body.querySelectorAll('.btn-finalize-broadcast-swap').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();

          const ruleId = Number(btn.dataset.id);
          const chosenCandId = Number(btn.dataset.candId);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (!rule || !chosenCandId) {
            showToast('Não foi possível identificar o pedido de troca ou o elemento selecionado.');
            return;
          }

          const responses = getAcceptedBroadcastResponsesForRequester(rule, uid);
          const chosenResp = responses.find((resp) => Number(resp.elementId) === chosenCandId);
          if (!chosenResp) {
            showToast('A resposta selecionada já não se encontra disponível.');
            return;
          }

          const finalEndDate = chosenResp.endDate || rule.endDate || '';
          const finalShiftCode2 = chosenResp.shiftCode2 || rule.shiftCode2 || '';

          if (!Array.isArray(rule.originalTargetIds) || rule.originalTargetIds.length === 0) {
            rule.originalTargetIds = Array.isArray(rule.targetIds) && rule.targetIds.length > 0
              ? [...rule.targetIds]
              : [chosenCandId];
          }
          rule.el2 = chosenCandId;
          rule.targetIds = [chosenCandId];
          rule.isBroadcast = false;
          if (finalEndDate) {
            rule.endDate = finalEndDate;
          }
          if (finalShiftCode2) {
            rule.shiftCode2 = finalShiftCode2;
          }
          rule.approvals = { [Number(rule.el1)]: true, [chosenCandId]: true };
          rule.status = 'approved';
          rule.finalConfirmationNotification = {
            recipientId: chosenCandId,
            requesterId: Number(rule.el1),
            startDate: rule.startDate || '',
            shiftCode1: rule.shiftCode1 || rule.shiftCode || '',
            endDate: finalEndDate,
            shiftCode2: finalShiftCode2,
            createdAt: new Date().toISOString(),
            dismissed: false
          };

          saveState();
          if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          dispatchImmediateSwapEmailNotification(rule, 'approved', [chosenCandId]);
          updateNotificationsBadge(false);
          renderActiveView();
          openNotificationsModal();
          const candEl = getElementById(chosenCandId);
          if (rule.startDate && typeof jumpCalendarToSwapDate === 'function') jumpCalendarToSwapDate(rule.startDate, false);
          showToast(`Troca aceite definitivamente com ${candEl ? getFirstAndLastName(candEl.name) : 'o elemento'}!`);
        });
      });

      body.querySelectorAll('.btn-approve-swap').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (!rule) return;

          if (rule.category === 'normal' && (rule.isBroadcast || !rule.el2 || (Array.isArray(rule.targetIds) && rule.targetIds.length > 1))) {
            const dateInp = body.querySelector(`.notif-destroca-date[data-id="${ruleId}"]`);
            const shiftSel = body.querySelector(`.notif-destroca-shift[data-id="${ruleId}"]`);
            const rawChosenVisualDestroca = dateInp ? dateInp.value : '';
            const chosenShift2 = shiftSel ? shiftSel.value : '';
            const chosenDestroca = fromVisualDestrocaDateForT0Minus1(rawChosenVisualDestroca, chosenShift2);

            const hasValidPaybackSelection = Boolean(
              chosenDestroca &&
              chosenShift2 &&
              canRequesterPayBackSwapOnDate(rule.el1, uid, rule.startDate, chosenDestroca, rule.shiftCode1 || rule.shiftCode || '')
            );

            if (!hasValidPaybackSelection && !canElementCoverShiftOnDate(uid, rule.shiftCode1, rule.startDate)) {
              const st = getElementDayStatusForNormalSwap(uid, rule.startDate);
              const turnosAtuais = (st.workShifts || []).map((w) => getShiftConfig(w.code).code).join('+') || (st.isFolga ? 'Folga' : 'Sem escala');
              showToast(`Não cumpre os critérios na Data da Troca (${formatDatePT(rule.startDate)}): tem "${turnosAtuais}" para cobrir ${getShiftConfig(rule.shiftCode1).code}.`);
              return;
            }
            if (chosenDestroca && !chosenShift2) {
              showToast('Selecione um turno compatível na Data de Destroca ou deixe a data vazia.');
              return;
            }
            if (chosenDestroca && chosenShift2) {
              const cleanShift2 = String(chosenShift2).split('|')[0].trim().toUpperCase();
              if (!canElementCoverShiftOnDate(rule.el1, cleanShift2, chosenDestroca)) {
                showToast(`O elemento que pediu a troca não cumpre os critérios na Data da Destroca (${formatDatePT(chosenDestroca)}).`);
                return;
              }
            }

            const requesterTargetId = Number(rule.requestedBy || rule.el1 || 0);
            const isMultiTarget = Array.isArray(rule.targetIds) && rule.targetIds.length > 1;
            if (isMultiTarget) {
              if (!Array.isArray(rule.acceptedBy)) rule.acceptedBy = [];
              rule.acceptedBy = rule.acceptedBy.filter((item) => Number(item.elementId) !== Number(uid));
              rule.acceptedBy.push({
                elementId: uid,
                endDate: chosenDestroca || '',
                shiftCode2: chosenShift2 || '',
                acceptedAt: new Date().toISOString()
              });
              if (!rule.approvals) rule.approvals = { [Number(rule.el1)]: true };
              rule.approvals[uid] = true;
              rule.status = 'pending';
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              if (requesterTargetId > 0) {
                dispatchImmediateSwapEmailNotification(rule, 'accepted', [requesterTargetId], {
                  acceptedById: uid,
                  destrocaDate: chosenDestroca || '',
                  shiftCode2: chosenShift2 || ''
                });
              }
              updateNotificationsBadge(false);
              renderActiveView();
              openNotificationsModal();
              showToast('Aceitação enviada! O elemento que pediu a troca foi notificado para escolher e oficializar.');
              return;
            }

            if (chosenDestroca && chosenShift2) {
              if (!Array.isArray(rule.acceptedBy)) rule.acceptedBy = [];
              rule.acceptedBy = rule.acceptedBy.filter((item) => Number(item.elementId) !== Number(uid));
              rule.acceptedBy.push({
                elementId: uid,
                endDate: chosenDestroca,
                shiftCode2: chosenShift2,
                acceptedAt: new Date().toISOString()
              });
              rule.el2 = uid;
              rule.targetIds = [uid];
              rule.isBroadcast = true;
              rule.endDate = chosenDestroca;
              rule.shiftCode2 = chosenShift2;
              rule.approvals = { [Number(rule.el1)]: true, [uid]: true };
              rule.status = 'pending';
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              if (requesterTargetId > 0) {
                dispatchImmediateSwapEmailNotification(rule, 'accepted', [requesterTargetId], {
                  acceptedById: uid,
                  destrocaDate: chosenDestroca,
                  shiftCode2: chosenShift2
                });
              }
              updateNotificationsBadge(false);
              renderActiveView();
              openNotificationsModal();
              showToast('Troca aceite com destroca! Pode editar a data da destroca até o requerente autorizar.');
              return;
            }

            rule.el2 = uid;
            rule.targetIds = [uid];
            rule.isBroadcast = false;
            rule.approvals = { [Number(rule.el1)]: true, [uid]: true };
            rule.status = 'approved';
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
            if (requesterTargetId > 0) {
              dispatchImmediateSwapEmailNotification(rule, 'accepted', [requesterTargetId], {
                acceptedById: uid,
                destrocaDate: '',
                shiftCode2: ''
              });
            }
            updateNotificationsBadge(false);
            renderActiveView();
            openNotificationsModal();
            if (rule.startDate && typeof jumpCalendarToSwapDate === 'function') jumpCalendarToSwapDate(rule.startDate, false);
            showToast('Troca aceite e oficializada no calendário!');
            return;
          }

          if (!rule.approvals) rule.approvals = {};
          rule.approvals[uid] = true;
          const parts = getSwapParticipants(rule);
          parts.forEach((pid) => {
            if (!elementHasEmail(pid)) rule.approvals[pid] = true;
          });
          const allApproved = parts.every((pid) => rule.approvals[pid] === true);
          const otherTwoIds = parts.filter((pid) => Number(pid) !== Number(uid));

          if (rule.category === 'certas') {
            if (!Array.isArray(rule.certasShiftsSummary) || rule.certasShiftsSummary.length === 0) {
              rule.certasShiftsSummary = buildCertasShiftsSummaryList(rule);
            }
            if (!Array.isArray(rule.certasAcceptances)) rule.certasAcceptances = [];
            rule.certasAcceptances = rule.certasAcceptances.filter(
              (acc) => Number(acc && acc.acceptedById) !== Number(uid)
            );
            rule.certasAcceptances.push({
              acceptedById: Number(uid),
              notifyIds: otherTwoIds,
              acceptedAt: new Date().toISOString(),
              dismissedBy: []
            });
          }

          if (allApproved) {
            rule.status = 'approved';
            if (rule.category === 'certas') {
              const recipientsWithEmail = parts.filter((pid) => Number(pid) !== requesterId && elementHasEmail(pid));
              rule.certasFinalNotifications = recipientsWithEmail.length > 0
                ? parts.filter((pid) => elementHasEmail(pid)).map((pid) => ({
                    recipientId: Number(pid),
                    createdAt: new Date().toISOString(),
                    dismissed: false
                  }))
                : [];
            }
          }

          saveState();
          if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();

          // Nas Trocas Normais com data de destroca já definida no pedido inicial, avisa por email quem pediu a troca
          if (rule.category === 'normal') {
            const requesterTargetId = Number(rule.requestedBy || rule.el1 || 0);
            if (requesterTargetId > 0 && requesterTargetId !== Number(uid)) {
              dispatchImmediateSwapEmailNotification(rule, 'accepted', [requesterTargetId], {
                acceptedById: uid,
                destrocaDate: rule.endDate || '',
                shiftCode2: rule.shiftCode2 || ''
              });
            }
          }

          updateNotificationsBadge(false);
          renderActiveView();
          openNotificationsModal();
          showToast(allApproved
            ? 'Troca autorizada por todos, oficializada no calendário e notificada aos 3 elementos!'
            : 'A sua confirmação foi registada e notificada aos outros dois elementos.');
        });
      });

      body.querySelectorAll('.btn-admin-force-approve').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!isAdmin()) return;
          const rule = appState.swapRules.find((r) => Number(r.id) === Number(btn.dataset.id));
          if (!rule) return;
          if (!rule.approvals) rule.approvals = {};
          const forceParts = getSwapParticipants(rule);
          forceParts.forEach((pid) => { rule.approvals[pid] = true; });
          rule.status = 'approved';
          if (rule.category === 'certas') {
            if (!Array.isArray(rule.certasShiftsSummary) || rule.certasShiftsSummary.length === 0) {
              rule.certasShiftsSummary = buildCertasShiftsSummaryList(rule);
            }
            rule.certasFinalNotifications = forceParts.map((pid) => ({
              recipientId: Number(pid),
              createdAt: new Date().toISOString(),
              dismissed: false
            }));
          }
          saveState();
          if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          updateNotificationsBadge(false);
          renderActiveView();
          openNotificationsModal();
          showToast('Troca autorizada pelo Administrador!');
        });
      });

      body.querySelectorAll('.btn-reject-swap').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === id);
          if (!rule) return;

          if (
            rule.category === 'normal' &&
            rule.status === 'pending' &&
            Array.isArray(rule.targetIds) &&
            rule.targetIds.length > 1 &&
            rule.targetIds.map(Number).includes(uid) &&
            Number(rule.el1) !== uid &&
            !isAdmin()
          ) {
            openConfirmDialog('Recusar Pedido de Troca', 'Deseja recusar este pedido de troca para si?', () => {
              if (!Array.isArray(rule.originalTargetIds) || rule.originalTargetIds.length === 0) {
                rule.originalTargetIds = [...rule.targetIds];
              }
              if (!Array.isArray(rule.rejectedBy)) rule.rejectedBy = [];
              if (!rule.rejectedBy.map(Number).includes(uid)) {
                rule.rejectedBy.push(uid);
              }
              rule.targetIds = rule.targetIds.map(Number).filter((tid) => tid !== uid);
              if (Array.isArray(rule.acceptedBy)) {
                rule.acceptedBy = rule.acceptedBy.filter((item) => Number(item.elementId) !== uid);
              }
              if (rule.approvals) delete rule.approvals[uid];
              if (rule.targetIds.length === 1) {
                rule.el2 = rule.targetIds[0];
              }
              const requesterTargetId = Number(rule.requestedBy || rule.el1 || 0);
              if (requesterTargetId > 0 && requesterTargetId !== Number(uid)) {
                addRejectionNotificationToRule(rule, requesterTargetId, uid);
              }
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              if (requesterTargetId > 0 && requesterTargetId !== Number(uid)) {
                dispatchImmediateSwapEmailNotification(rule, 'rejected', [requesterTargetId], { rejectedById: uid });
              }
              updateNotificationsBadge(false);
              renderActiveView();
              openNotificationsModal();
              showToast('Pedido de troca recusado e registado no histórico.');
            });
            return;
          }

          if (isAdmin()) {
            executeAdminSwapDeletionWithPrompt(rule, () => {
              openNotificationsModal();
            });
            return;
          }

          const info = describeRule(rule);
          const needsConsent = !canDeleteSwapDirectlyWithoutConsent(rule, uid);

          if (needsConsent) {
            const reqEl = getElementById(uid);
            const reqName = reqEl ? getFirstAndLastName(reqEl.name) : 'O elemento';
            const confirmMsg =
              `Esta troca já tem aceitação.\n\n` +
              `Será enviada uma notificação a informar que ${reqName} pretende anular a troca (${info.tipo} • ${info.datas}) e a perguntar se aceita. A troca só será apagada após a concordância.`;
            openConfirmDialog('Solicitar Anulação de Troca', confirmMsg, () => {
              const res = initiateOrAgreeSwapCancellation(rule, uid);
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              dispatchImmediateSwapEmailNotification(rule, 'cancellation_request', res.pendingForIds || []);
              updateNotificationsBadge(false);
              renderActiveView();
              openNotificationsModal();
              showToast('Pedido de anulação enviado. Aguarda a concordância da outra parte.');
            });
            return;
          }

          const confirmMsg =
            `Tem a certeza que pretende recusar/eliminar esta Troca (${info.tipo})?\n\n` +
            `• ${info.datas}\n` +
            `• Elementos: ${info.resumo}`;
          openConfirmDialog('Recusar / Eliminar Troca', confirmMsg, () => {
            const ruleSnapshot = JSON.parse(JSON.stringify(rule));
            const requesterId = Number(ruleSnapshot.requestedBy || (ruleSnapshot.category === 'normal' ? ruleSnapshot.el1 : ruleSnapshot.elA) || 0);
            const isRequesterCancelling = requesterId > 0 && Number(uid) === requesterId;
            if (isRequesterCancelling) {
              if (typeof window.recordDeletedEntity === 'function') window.recordDeletedEntity('swap', id);
              appState.swapRules = appState.swapRules.filter((r) => Number(r.id) !== id);
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              const otherRecipients = getSwapParticipants(ruleSnapshot).filter((pid) => Number(pid) !== Number(uid));
              if (otherRecipients.length > 0) {
                dispatchImmediateSwapEmailNotification(ruleSnapshot, 'cancelled', otherRecipients);
              }
              updateNotificationsBadge(false);
              renderActiveView();
              openNotificationsModal();
              showToast('Pedido de troca cancelado e removido.');
            } else {
              rule.status = 'rejected';
              if (!Array.isArray(rule.rejectedBy)) rule.rejectedBy = [];
              if (!rule.rejectedBy.map(Number).includes(Number(uid))) {
                rule.rejectedBy.push(Number(uid));
              }
              if (requesterId > 0) {
                addRejectionNotificationToRule(rule, requesterId, uid);
              }
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              if (requesterId > 0) {
                dispatchImmediateSwapEmailNotification(ruleSnapshot, 'rejected', [requesterId], { rejectedById: uid });
              }
              updateNotificationsBadge(false);
              renderActiveView();
              openNotificationsModal();
              const nextPend = typeof getFirstPendingSwapDateForCurrentUser === 'function' ? getFirstPendingSwapDateForCurrentUser() : null;
              if (nextPend && typeof jumpCalendarToSwapDate === 'function') jumpCalendarToSwapDate(nextPend, true);
              else if (ruleSnapshot.startDate && typeof jumpCalendarToSwapDate === 'function') jumpCalendarToSwapDate(ruleSnapshot.startDate, false);
              showToast('Pedido de troca recusado! O requerente será notificado e o calendário pendente foi revertido.');
            }
          });
        });
      });

      body.querySelector('#btnEnableBrowserNotificationsInModal')?.addEventListener('click', () => {
        requestBrowserNotificationPermissionFromGesture().then(() => {
          openNotificationsModal();
        });
      });

      body.querySelectorAll('.btn-dismiss-certa-acc-notif').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (rule && Array.isArray(rule.certasAcceptances)) {
            rule.certasAcceptances.forEach((acc) => {
              if (!acc || Number(acc.acceptedById) === Number(uid)) return;
              if (!Array.isArray(acc.dismissedBy)) acc.dismissedBy = [];
              if (!acc.dismissedBy.map(Number).includes(Number(uid))) {
                acc.dismissedBy.push(Number(uid));
              }
            });
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          }
          updateNotificationsBadge(false);
          openNotificationsModal();
        });
      });

      body.querySelectorAll('.btn-dismiss-rejected-notif').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rejId = btn.dataset.rejId || '';
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (rule && Array.isArray(rule.rejectionNotifications)) {
            rule.rejectionNotifications.forEach((n) => {
              if (n && Number(n.recipientId) === Number(uid) && (!rejId || String(n.id || '') === String(rejId))) {
                n.dismissed = true;
              }
            });
            const hasRemainingActive = rule.rejectionNotifications.some((n) => n && !n.dismissed);
            if (rule.status === 'rejected' && !hasRemainingActive) {
              if (typeof window.recordDeletedEntity === 'function') window.recordDeletedEntity('swap', ruleId);
              appState.swapRules = appState.swapRules.filter((r) => Number(r.id) !== ruleId);
            }
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          }
          updateNotificationsBadge(false);
          openNotificationsModal();
        });
      });

      body.querySelectorAll('.btn-dismiss-finalized-notif').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ruleId = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === ruleId);
          if (rule) {
            if (rule.category === 'certas' && Array.isArray(rule.certasFinalNotifications)) {
              rule.certasFinalNotifications.forEach((n) => {
                if (n && Number(n.recipientId) === Number(uid)) {
                  n.dismissed = true;
                }
              });
            }
            if (rule.finalConfirmationNotification && Number(rule.finalConfirmationNotification.recipientId) === Number(uid)) {
              rule.finalConfirmationNotification.dismissed = true;
            }
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
          }
          updateNotificationsBadge(false);
          openNotificationsModal();
        });
      });

      const firstPendingIso = typeof getFirstPendingSwapDateForCurrentUser === 'function'
        ? getFirstPendingSwapDateForCurrentUser()
        : null;
      if (firstPendingIso && typeof jumpCalendarToSwapDate === 'function') {
        jumpCalendarToSwapDate(firstPendingIso, true);
      }

      document.getElementById('notificationsModal').classList.remove('hidden');
    }

    let notifHistDirectionFilter = 'all'; // 'all' | 'received' | 'sent'
    let notifHistStatusFilter = 'all'; // 'all' | 'pending' | 'answered'

    function getHiddenNotifKeysSet() {
      const prefs = getCurrentUserPrefs();
      return new Set(Array.isArray(prefs.hiddenNotifKeys) ? prefs.hiddenNotifKeys.map(String) : []);
    }

    function hideNotifKeyForCurrentUser(notifKey) {
      if (!notifKey) return;
      const prefs = getCurrentUserPrefs();
      if (!Array.isArray(prefs.hiddenNotifKeys)) prefs.hiddenNotifKeys = [];
      const k = String(notifKey);
      if (!prefs.hiddenNotifKeys.includes(k)) {
        prefs.hiddenNotifKeys.push(k);
        saveState();
        if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
      }
    }

    function buildUserNotificationHistoryEntries(overrideUid = undefined) {
      const uid = overrideUid !== undefined ? overrideUid : getCurrentUserId();
      if (!uid) return [];
      const hiddenSet = getHiddenNotifKeysSet();
      const entries = [];

      const formatElNameWithScale = (id) => {
        const el = getElementById(id);
        if (!el) return `Elemento ${id}`;
        const name = getFirstAndLastName(el.name);
        return el.scaleNum ? `[${el.scaleNum}] ${name}` : name;
      };

      const renderRoutingSummaryHtml = (senderId, recipientIds, answeredItems, missingIds) => {
        const senderLabel = formatElNameWithScale(senderId);
        const uniqueRecipients = Array.from(new Set((recipientIds || []).map(Number).filter((x) => x > 0)));
        const recipientsHtml = uniqueRecipients.length > 0
          ? uniqueRecipients.map((rid) => `<strong>${formatElNameWithScale(rid)}</strong>`).join(', ')
          : '—';

        const answeredChips = (answeredItems || []).length > 0
          ? answeredItems.map((item) => {
              const label = formatElNameWithScale(item.id);
              if (item.decision === 'rejected') {
                return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold">✕ ${label} (Recusou)</span>`;
              }
              return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">✓ ${label}${item.extra ? ` (${item.extra})` : ''}</span>`;
            }).join(' ')
          : '<span class="text-slate-400">Ninguém respondeu ainda</span>';

        const missingChips = (missingIds || []).length > 0
          ? missingIds.map((mid) => `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">⏳ ${formatElNameWithScale(mid)}</span>`).join(' ')
          : '<span class="text-emerald-300 font-semibold">Todos responderam</span>';

        return `
          <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2 space-y-1 text-[11px]">
            <div><span class="text-slate-400">📤 Enviada por:</span> <strong class="text-white">${senderLabel}</strong></div>
            <div><span class="text-slate-400">📥 Para:</span> ${recipientsHtml}</div>
            <div class="flex flex-wrap items-center gap-1 pt-0.5">
              <span class="text-slate-400">✅ Já respondeu:</span> ${answeredChips}
            </div>
            <div class="flex flex-wrap items-center gap-1">
              <span class="text-slate-400">⏳ Falta responder:</span> ${missingChips}
            </div>
          </div>
        `;
      };

      (appState.swapRules || []).forEach((r) => {
        if (!r || !r.id) return;
        const reqCheckId = Number(r.requestedBy || (r.category === 'certas' ? r.elA : r.el1) || 0);
        const otherParts = getSwapParticipants(r).filter((pid) => Number(pid) !== reqCheckId);
        const allRecipientsLackEmail = otherParts.length > 0 && otherParts.every((pid) => !elementHasEmail(pid));
        if (r.noEmailAutoApproved || (r.status === 'approved' && allRecipientsLackEmail)) return;
        const ruleId = Number(r.id);

        if (r.category === 'normal') {
          const el1 = Number(r.el1);
          const el2 = Number(r.el2 || 0);
          const reqBy = Number(r.requestedBy || el1);
          const isSender = (el1 === uid || reqBy === uid);
          const targetList = Array.isArray(r.targetIds) && r.targetIds.length > 0
            ? r.targetIds.map(Number).filter((x) => x > 0 && x !== el1)
            : (el2 && el2 !== el1 ? [el2] : []);
          const origTargets = Array.isArray(r.originalTargetIds) && r.originalTargetIds.length > 0
            ? r.originalTargetIds.map(Number).filter((x) => x > 0 && x !== el1)
            : targetList;
          const allRecipients = Array.from(new Set([...origTargets, ...targetList, ...(el2 && el2 !== el1 ? [el2] : [])]));

          const rejectedIds = Array.isArray(r.rejectedBy) ? r.rejectedBy.map(Number).filter((x) => x > 0) : [];
          const acceptedArr = Array.isArray(r.acceptedBy) ? r.acceptedBy : [];

          const isRecipient = !isSender && (
            el2 === uid ||
            targetList.includes(uid) ||
            origTargets.includes(uid) ||
            rejectedIds.includes(uid) ||
            (r.approvals && Object.prototype.hasOwnProperty.call(r.approvals, uid)) ||
            acceptedArr.some((a) => Number(a && a.elementId) === uid)
          );

          if (!isSender && !isRecipient) return;

          const answeredMap = new Map();
          acceptedArr.forEach((a) => {
            const aid = Number(a && a.elementId);
            if (aid > 0 && aid !== el1) {
              answeredMap.set(aid, { id: aid, decision: 'accepted', extra: 'Aceitou' });
            }
          });
          if (r.approvals && typeof r.approvals === 'object') {
            Object.entries(r.approvals).forEach(([k, v]) => {
              const aid = Number(k);
              if (aid > 0 && aid !== el1 && v === true && !answeredMap.has(aid)) {
                answeredMap.set(aid, { id: aid, decision: 'accepted', extra: 'Aceitou' });
              }
            });
          }
          if (r.status === 'approved' && el2 > 0 && el2 !== el1 && !answeredMap.has(el2)) {
            answeredMap.set(el2, { id: el2, decision: 'accepted', extra: 'Aceitou' });
          }
          rejectedIds.forEach((rid) => {
            if (rid > 0 && rid !== el1) {
              answeredMap.set(rid, { id: rid, decision: 'rejected', extra: 'Recusou' });
            }
          });

          const answeredItems = Array.from(answeredMap.values());
          const missingIds = r.status === 'pending'
            ? allRecipients.filter((rid) => !answeredMap.has(rid))
            : [];

          const routingHtml = renderRoutingSummaryHtml(reqBy || el1, allRecipients, answeredItems, missingIds);

          const startVisual = toVisualDestrocaDateForT0Minus1(r.startDate, r.shiftCode1 || r.shiftCode || '');
          const shift1Str = formatShiftSiglaAndLabel(r.shiftCode1 || r.shiftCode || '');
          const hasEnd = Boolean(r.endDate && r.shiftCode2);
          const endVisual = hasEnd ? toVisualDestrocaDateForT0Minus1(r.endDate, r.shiftCode2) : '';
          const shift2Str = hasEnd ? formatShiftSiglaAndLabel(r.shiftCode2) : '';

          if (isSender) {
            const key = `sent_rule_${ruleId}`;
            if (hiddenSet.has(key)) return;

            const isPending = r.status === 'pending';
            let statusCategory = isPending ? 'pending' : 'answered';
            let statusBadge = '';
            let extraNoteLines = [];

            if (r.cancellationRequest && Array.isArray(r.cancellationRequest.pendingForIds) && r.cancellationRequest.pendingForIds.length > 0) {
              statusCategory = 'pending';
              const waitNames = r.cancellationRequest.pendingForIds.map((pid) => formatElNameWithScale(pid)).join(', ');
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">⚠️ Anulação pendente (falta: ${waitNames})</span>`;
            } else if (r.status === 'approved') {
              const chosenEl = el2 ? formatElNameWithScale(el2) : 'Colega';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">✅ Respondida / Concluída</span>`;
              extraNoteLines.push(`Troca oficializada entre <strong>${formatElNameWithScale(el1)}</strong> e <strong>${chosenEl}</strong>.`);
            } else if (r.status === 'rejected') {
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">✕ Recusada</span>`;
            } else {
              if (allRecipients.length > 1) {
                statusBadge = answeredItems.length > 0
                  ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">⏳ ${answeredItems.length}/${allRecipients.length} responderam</span>`
                  : `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">⏳ Pendente (0/${allRecipients.length})</span>`;
              } else {
                const targetName = allRecipients[0] ? formatElNameWithScale(allRecipients[0]) : 'Colega';
                const targetAccepted = answeredItems.some((x) => x.decision === 'accepted');
                statusBadge = targetAccepted
                  ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/20 text-sky-300 border border-sky-500/40">⏳ Aceite por ${targetName} (aguarda sua confirmação)</span>`
                  : `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">⏳ Pendente de resposta de ${targetName}</span>`;
              }
            }

            entries.push({
              key,
              ruleId,
              direction: 'sent',
              statusCategory,
              title: isDoubleShiftSwapSelection(r.shiftCode1 || r.shiftCode || '') ? 'Pedido de Troca Enviado (Os 2 Turnos seguidos)' : 'Pedido de Troca Enviado',
              statusBadge,
              trocaInfo: `${formatDatePT(startVisual)} • ${shift1Str}`,
              destrocaInfo: hasEnd ? `${formatDatePT(endVisual)} • ${shift2Str}` : 'Sem destroca definida',
              detailHtml: routingHtml + (extraNoteLines.length ? `<div class="mt-1.5">${extraNoteLines.join('<br/>')}</div>` : ''),
              sortTs: ruleId
            });
          }

          if (isRecipient) {
            const key = `recv_rule_${ruleId}`;
            if (hiddenSet.has(key)) return;

            const senderName = formatElNameWithScale(reqBy || el1);
            const myAcceptedObj = acceptedArr.find((a) => Number(a && a.elementId) === uid) || null;
            const iAnsweredYes = Boolean(myAcceptedObj || (r.approvals && r.approvals[uid] === true));
            const iRejected = rejectedIds.includes(uid);
            const isApprovedWithMe = r.status === 'approved' && Number(r.el2) === uid;
            const isApprovedWithOther = r.status === 'approved' && Number(r.el2) !== uid;

            let statusCategory = 'pending';
            let statusBadge = '';
            let extraNoteLines = [];

            if (iRejected) {
              statusCategory = 'answered';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">✕ Respondida / Concluída (Recusou)</span>`;
            } else if (isApprovedWithMe) {
              statusCategory = 'answered';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">✅ Respondida / Concluída (Oficializada consigo)</span>`;
            } else if (isApprovedWithOther) {
              const chosenAcceptorName = el2 ? formatElNameWithScale(el2) : 'outro colega';
              statusCategory = 'answered';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-700 text-slate-200 border border-slate-500">✓ Respondida / Concluída</span>`;
              extraNoteLines.push(`A troca pretendida foi concluída entre <strong>${senderName}</strong> e <strong>${chosenAcceptorName}</strong>.`);
            } else if (r.status === 'rejected') {
              statusCategory = 'answered';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">✕ Recusada / Cancelada</span>`;
            } else if (iAnsweredYes) {
              statusCategory = 'answered';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/20 text-sky-300 border border-sky-500/40">✓ Já respondeu (aguarda confirmação de ${senderName})</span>`;
              if (myAcceptedObj && myAcceptedObj.endDate) {
                const myVisDest = toVisualDestrocaDateForT0Minus1(myAcceptedObj.endDate, myAcceptedObj.shiftCode2);
                const myShift2 = formatShiftSiglaAndLabel(myAcceptedObj.shiftCode2);
                extraNoteLines.push(`Destroca que propôs: <strong>${formatDatePT(myVisDest)}</strong> (${myShift2})`);
              }
            } else {
              statusCategory = 'pending';
              statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">⏳ Pendente da sua resposta</span>`;
            }

            const dispEndVisual = (myAcceptedObj && myAcceptedObj.endDate)
              ? toVisualDestrocaDateForT0Minus1(myAcceptedObj.endDate, myAcceptedObj.shiftCode2)
              : endVisual;
            const dispShift2 = (myAcceptedObj && myAcceptedObj.shiftCode2)
              ? formatShiftSiglaAndLabel(myAcceptedObj.shiftCode2)
              : shift2Str;

            entries.push({
              key,
              ruleId,
              direction: 'received',
              statusCategory,
              title: isDoubleShiftSwapSelection(r.shiftCode1 || r.shiftCode || '') ? 'Pedido de Troca Recebido (Os 2 Turnos seguidos)' : 'Pedido de Troca Recebido',
              statusBadge,
              trocaInfo: `${formatDatePT(startVisual)} • ${shift1Str}`,
              destrocaInfo: dispEndVisual ? `${formatDatePT(dispEndVisual)} • ${dispShift2}` : 'Sem destroca definida',
              detailHtml: routingHtml + (extraNoteLines.length ? `<div class="mt-1.5">${extraNoteLines.join('<br/>')}</div>` : ''),
              sortTs: ruleId
            });
          }
        } else if (r.category === 'certas') {
          const parts = [Number(r.elA), Number(r.elB), Number(r.elC)].filter((n) => n > 0);
          const reqBy = Number(r.requestedBy || r.elA || 0);
          if (!parts.includes(uid) && reqBy !== uid) return;
          const isSender = reqBy === uid;
          const key = `${isSender ? 'sent' : 'recv'}_certa_${ruleId}`;
          if (hiddenSet.has(key)) return;

          const recipientParts = parts.filter((pid) => pid !== reqBy);
          const answeredCertas = parts
            .filter((pid) => r.status === 'approved' || (r.approvals && r.approvals[pid] === true))
            .map((pid) => ({
              id: pid,
              decision: 'accepted',
              extra: pid === reqBy ? 'Iniciou' : 'Aceitou'
            }));
          const missingCertasIds = r.status === 'approved'
            ? []
            : parts.filter((pid) => !(r.approvals && r.approvals[pid] === true));

          const routingHtml = renderRoutingSummaryHtml(reqBy, recipientParts, answeredCertas, missingCertasIds);

          const hasCancelPending = Boolean(r.cancellationRequest && Array.isArray(r.cancellationRequest.pendingForIds) && r.cancellationRequest.pendingForIds.length > 0);
          const iApproved = Boolean(r.approvals && r.approvals[uid] === true);
          const statusCategory = hasCancelPending ? 'pending' : (r.status === 'approved' ? 'answered' : 'pending');
          const missingCertasNames = missingCertasIds.map((pid) => formatElNameWithScale(pid));
          const cancelWaitNames = hasCancelPending ? r.cancellationRequest.pendingForIds.map((pid) => formatElNameWithScale(pid)).join(', ') : '';
          const statusBadge = hasCancelPending
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">⚠️ Anulação pendente (falta: ${cancelWaitNames})</span>`
            : (r.status === 'approved'
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">✓ Oficializada</span>`
              : (iApproved
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/20 text-sky-300 border border-sky-500/40">⏳ Já confirmou (falta: ${missingCertasNames.join(', ') || 'restante'})</span>`
                : `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">⏳ Pendente da sua resposta</span>`));

          entries.push({
            key,
            ruleId,
            direction: isSender ? 'sent' : 'received',
            statusCategory,
            title: r.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${r.elevador || '16-00'})`,
            statusBadge,
            trocaInfo: `${formatDatePT(r.startDate)} a ${formatDatePT(r.endDate)}`,
            destrocaInfo: '',
            detailHtml: routingHtml,
            sortTs: ruleId
          });
        }
      });

      entries.sort((a, b) => {
        if (Number(b.sortTs) !== Number(a.sortTs)) return Number(b.sortTs) - Number(a.sortTs);
        return String(b.key || '').localeCompare(String(a.key || ''));
      });
      return entries;
    }

    let notifHistSearchQuery = '';
    let adminSelectedNotifTarget = ''; // '' = todos, 'e:<id>' = elemento nível 2, 'g:<id>' = convidado nível 3
    let adminExplicitlyChoseAllElements = false;

    function getActiveElementForAdminElevator() {
      const candidateIds = [
        appState && appState.selectedElement ? Number(appState.selectedElement) : 0,
        appState && appState.preferredElementId ? Number(appState.preferredElementId) : 0,
        typeof getCurrentUserId === 'function' && getCurrentUserId() ? Number(getCurrentUserId()) : 0
      ].filter((id) => id > 0);

      for (const id of candidateIds) {
        const found = (appState.elements || []).find((el) => Number(el.id) === id);
        if (found) return found;
      }
      return null;
    }

    function populateAdminNotificationsElevator() {
      const wrap = document.getElementById('adminNotifElementElevatorWrap');
      const sel = document.getElementById('adminNotifElementSelect');
      if (!wrap || !sel) return;

      if (!isAdmin()) {
        wrap.classList.add('hidden');
        adminSelectedNotifTarget = '';
        adminExplicitlyChoseAllElements = false;
        return;
      }

      wrap.classList.remove('hidden');

      const activeEl = getActiveElementForAdminElevator();
      const activeElId = activeEl ? Number(activeEl.id) : 0;

      const sortedByScale = [...(appState.elements || [])].sort((a, b) => compareScaleNumbers(a, b));
      const level3Guests = [...(appState.guests || [])];

      let optionsHtml = '';

      if (activeEl) {
        const hasMailTag = String(activeEl.email || '').trim() ? '✉️' : '⚠️ sem email';
        optionsHtml += `<option value="e:${activeEl.id}">⭐ Ativo: ${formatElementShortLabel(activeEl)} (${hasMailTag})</option>`;
      }

      optionsHtml += `<option value="">Todos os elementos (Nível 2 e 3)</option>`;

      if (sortedByScale.length > 0) {
        optionsHtml += `<optgroup label="Elementos por Nr. de Escala">` + sortedByScale.map((el) => {
          const hasMailTag = String(el.email || '').trim() ? '✉️' : '⚠️ sem email';
          const activeMark = Number(el.id) === activeElId ? ' • Ativo' : '';
          return `<option value="e:${el.id}">${formatElementShortLabel(el)}${activeMark} (${hasMailTag})</option>`;
        }).join('') + `</optgroup>`;
      }

      if (level3Guests.length > 0) {
        optionsHtml += `<optgroup label="Convidados (Nível 3)">` + level3Guests.map((g) => {
          const hostEl = g.hostElementId ? getElementById(g.hostElementId) : null;
          const hostTxt = hostEl ? ` • Ref.: ${getFirstAndLastName(hostEl.name)}` : '';
          return `<option value="g:${g.id}">👤 ${g.name} (${g.email || 'sem email'}${hostTxt})</option>`;
        }).join('') + `</optgroup>`;
      }

      sel.innerHTML = optionsHtml;

      const validValues = new Set(Array.from(sel.options).map((o) => o.value));
      if (adminSelectedNotifTarget && validValues.has(adminSelectedNotifTarget)) {
        sel.value = adminSelectedNotifTarget;
      } else if (!adminExplicitlyChoseAllElements && activeEl && validValues.has(`e:${activeEl.id}`)) {
        adminSelectedNotifTarget = `e:${activeEl.id}`;
        sel.value = adminSelectedNotifTarget;
      } else {
        adminSelectedNotifTarget = '';
        sel.value = '';
      }
    }

    function getAdminInspectedUserContext() {
      if (!isAdmin() || !adminSelectedNotifTarget) {
        return { uid: getCurrentUserId(), isAdminInspectingOther: false, label: '' };
      }
      const [kind, rawId] = adminSelectedNotifTarget.split(':');
      const idNum = Number(rawId);
      if (kind === 'g') {
        const g = getGuestById(idNum);
        const hostId = g && g.hostElementId ? Number(g.hostElementId) : null;
        const hostEl = hostId ? getElementById(hostId) : null;
        return {
          uid: hostId,
          guestObj: g,
          isAdminInspectingOther: true,
          label: g ? `${g.name} (Nível 3${hostEl ? ' • Ref.: ' + getFirstAndLastName(hostEl.name) : ''})` : `Convidado ${idNum}`
        };
      }
      const el = getElementById(idNum);
      return {
        uid: idNum,
        elementObj: el,
        isAdminInspectingOther: true,
        label: el ? formatElementShortLabel(el) : `Elemento ${idNum}`
      };
    }

    function openNotificationsHistoryModal(resetToActiveElement = false) {
      const modal = document.getElementById('notificationsHistoryModal');
      const body = document.getElementById('notificationsHistoryModalBody');
      if (!modal || !body) return;

      if (resetToActiveElement && isAdmin()) {
        adminExplicitlyChoseAllElements = false;
        const activeEl = getActiveElementForAdminElevator();
        adminSelectedNotifTarget = activeEl ? `e:${activeEl.id}` : '';
      }

      populateAdminNotificationsElevator();

      const searchInp = document.getElementById('notifHistorySearchInput');
      const clearSearchBtn = document.getElementById('btnClearNotifHistorySearch');
      if (searchInp && searchInp.value !== notifHistSearchQuery) {
        searchInp.value = notifHistSearchQuery;
      }
      if (clearSearchBtn) {
        clearSearchBtn.classList.toggle('hidden', !String(notifHistSearchQuery || '').trim());
      }

      document.querySelectorAll('.notif-hist-tab').forEach((btn) => {
        const active = btn.dataset.notifTab === notifHistDirectionFilter;
        btn.className = active
          ? 'notif-hist-tab px-2.5 py-1 rounded-lg font-bold bg-amber-500 text-slate-950 transition'
          : 'notif-hist-tab px-2.5 py-1 rounded-lg font-semibold text-slate-300 hover:text-white transition';
      });

      document.querySelectorAll('.notif-hist-status').forEach((btn) => {
        const active = btn.dataset.notifStatus === notifHistStatusFilter;
        btn.className = active
          ? 'notif-hist-status px-2.5 py-1 rounded-lg font-bold bg-sky-600 text-white transition'
          : 'notif-hist-status px-2.5 py-1 rounded-lg font-semibold text-slate-300 hover:text-white transition';
      });

      const qNorm = String(notifHistSearchQuery || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const stripTagsAndAccents = (str) => String(str || '')
        .replace(/<[^>]*>/g, ' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const inspCtx = getAdminInspectedUserContext();
      let allEntries = [];
      if (isAdmin() && !adminSelectedNotifTarget) {
        const seenKeys = new Set();
        const level2Ids = (appState.elements || []).map((e) => Number(e.id)).filter((id) => id > 0);
        const guestHostIds = (appState.guests || []).map((g) => Number(g.hostElementId)).filter((id) => id > 0);
        const targetPool = Array.from(new Set([...level2Ids, ...guestHostIds]));
        targetPool.forEach((tid) => {
          buildUserNotificationHistoryEntries(tid).forEach((ent) => {
            const dedupKey = `${ent.ruleId}_${ent.direction}`;
            if (!seenKeys.has(dedupKey)) {
              seenKeys.add(dedupKey);
              allEntries.push(ent);
            }
          });
        });
        allEntries.sort((a, b) => Number(b.sortTs) - Number(a.sortTs));
      } else if (inspCtx.isAdminInspectingOther && inspCtx.guestObj && !inspCtx.uid) {
        allEntries = [];
      } else {
        allEntries = buildUserNotificationHistoryEntries(inspCtx.uid);
      }

      const filtered = allEntries.filter((item) => {
        if (notifHistDirectionFilter !== 'all' && item.direction !== notifHistDirectionFilter) return false;
        if (notifHistStatusFilter !== 'all' && item.statusCategory !== notifHistStatusFilter) return false;
        if (qNorm) {
          const dirText = item.direction === 'sent' ? 'enviada' : 'recebida';
          const statusText = item.statusCategory === 'pending' ? 'pendente' : 'respondida concluida';
          const searchable = stripTagsAndAccents(
            `${dirText} ${statusText} ${item.title} ${item.statusBadge} ${item.trocaInfo} ${item.destrocaInfo} ${item.detailHtml}`
          );
          if (!searchable.includes(qNorm)) return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        const emptyText = inspCtx.isAdminInspectingOther
          ? `Não existem notificações para ${inspCtx.label} neste filtro.`
          : 'Não existem notificações neste filtro.';
        body.innerHTML = `<p class="text-slate-400 text-center py-8">${emptyText}</p>`;
      } else {
        const bannerHtml = inspCtx.isAdminInspectingOther
          ? `<div class="bg-amber-500/10 border border-amber-400/40 rounded-xl px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
               <span>A consultar notificações de: <strong>${inspCtx.label}</strong></span>
               <span class="text-[10px] font-bold uppercase text-amber-300">Modo Admin</span>
             </div>`
          : '';

        body.innerHTML = bannerHtml + filtered.map((item) => {
          const dirBadge = item.direction === 'sent'
            ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">📤 Enviada</span>`
            : `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-teal-500/20 text-teal-300 border border-teal-500/40">📥 Recebida</span>`;

          const ruleObj = (appState.swapRules || []).find((r) => Number(r.id) === Number(item.ruleId));
          const canAdminMarkDone = Boolean(isAdmin() && ruleObj && ruleObj.status === 'pending');
          const canAdminDeleteSwap = Boolean(isAdmin() && ruleObj);

          return `
            <div class="bg-slate-800/85 border border-slate-700 rounded-2xl p-3 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-1.5">
                <div class="flex items-center gap-1.5 flex-wrap">
                  ${dirBadge}
                  <span class="font-extrabold text-white text-xs">${item.title}</span>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  ${item.statusBadge}
                  ${canAdminMarkDone ? `
                    <button type="button" data-rule-id="${item.ruleId}" title="Marcar como concluída e autorizar a troca"
                      class="btn-admin-complete-swap px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition">
                      ✓ Marcar Concluída
                    </button>
                  ` : ''}
                  ${canAdminDeleteSwap ? `
                    <button type="button" data-notif-key="${item.key}" title="Ocultar apenas este aviso da sua lista (não altera a troca nem a escala)"
                      class="btn-delete-user-notif px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-500 text-slate-100 font-bold text-[11px] transition">
                      👁️ Ocultar Aviso
                    </button>
                    <button type="button" data-rule-id="${item.ruleId}" title="Apagar troca do calendário de todos os envolvidos e reverter escala (Admin)"
                      class="btn-admin-delete-swap px-2 py-1 rounded-lg bg-rose-950/90 hover:bg-rose-900 border border-rose-700/60 text-rose-200 font-bold text-[11px] transition">
                      🗑️ Apagar Troca
                    </button>
                  ` : `
                    <button type="button" data-notif-key="${item.key}" title="Ocultar apenas esta notificação da sua lista (não altera a troca nem a escala)"
                      class="btn-delete-user-notif px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-500 text-slate-100 font-bold text-[11px] transition">
                      👁️ Ocultar Aviso
                    </button>
                  `}
                </div>
              </div>

              <div class="grid grid-cols-1 ${item.destrocaInfo ? 'sm:grid-cols-2' : ''} gap-1.5 text-[11px]">
                <div class="bg-slate-950/75 border border-slate-800 rounded-xl px-2.5 py-1.5">
                  <span class="text-slate-400">Troca:</span> <strong class="text-white">${item.trocaInfo}</strong>
                </div>
                ${item.destrocaInfo ? `
                  <div class="bg-slate-950/75 border border-slate-800 rounded-xl px-2.5 py-1.5">
                    <span class="text-slate-400">Destroca:</span> <strong class="text-amber-300">${item.destrocaInfo}</strong>
                  </div>
                ` : ''}
              </div>

              ${item.detailHtml ? `<div class="text-[11px] text-slate-300 leading-relaxed">${item.detailHtml}</div>` : ''}

              ${item.statusCategory === 'pending' && !inspCtx.isAdminInspectingOther ? `
                <div class="pt-0.5">
                  <button type="button" class="btn-open-pending-action-modal px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-[11px] transition">
                    Abrir nas Notificações Ativas →
                  </button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('');

        body.querySelectorAll('.btn-admin-complete-swap').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!isAdmin()) return;
            const rId = Number(btn.dataset.ruleId);
            const targetRule = (appState.swapRules || []).find((r) => Number(r.id) === rId);
            if (!targetRule) return;
            if (!targetRule.approvals || typeof targetRule.approvals !== 'object') {
              targetRule.approvals = {};
            }
            getSwapParticipants(targetRule).forEach((pid) => {
              targetRule.approvals[pid] = true;
            });
            targetRule.status = 'approved';
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
            updateNotificationsBadge(false);
            if (typeof renderActiveView === 'function') renderActiveView();
            openNotificationsHistoryModal(false);
            showToast('Notificação marcada como concluída e troca autorizada!');
          });
        });

        body.querySelectorAll('.btn-admin-delete-swap').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!isAdmin()) return;
            const rId = Number(btn.dataset.ruleId);
            const targetRule = (appState.swapRules || []).find((r) => Number(r.id) === rId);
            if (!targetRule) return;
            executeAdminSwapDeletionWithPrompt(targetRule, () => {
              openNotificationsHistoryModal(false);
            });
          });
        });

        body.querySelectorAll('.btn-delete-user-notif').forEach((btn) => {
          btn.addEventListener('click', () => {
            const k = btn.dataset.notifKey;
            hideNotifKeyForCurrentUser(k);
            openNotificationsHistoryModal(false);
            showToast('Aviso ocultado da sua lista. A troca e a escala mantêm-se inalteradas.');
          });
        });

        body.querySelectorAll('.btn-open-pending-action-modal').forEach((btn) => {
          btn.addEventListener('click', () => {
            closeNotificationsHistoryModal();
            openNotificationsModal();
          });
        });
      }

      modal.classList.remove('hidden');
    }

    function closeNotificationsHistoryModal() {
      const modal = document.getElementById('notificationsHistoryModal');
      if (modal) modal.classList.add('hidden');
    }

    document.addEventListener('DOMContentLoaded', () => {
      document.getElementById('adminNotifElementSelect')?.addEventListener('change', (e) => {
        adminSelectedNotifTarget = e.target.value || '';
        adminExplicitlyChoseAllElements = adminSelectedNotifTarget === '';
        openNotificationsHistoryModal(false);
      });
      document.getElementById('btnResetAdminNotifElement')?.addEventListener('click', () => {
        adminSelectedNotifTarget = '';
        adminExplicitlyChoseAllElements = true;
        openNotificationsHistoryModal(false);
      });
    });
