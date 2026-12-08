/* Turnos EP — v8_16_27 */
/* ==================== EXTENSÕES: MAIÚSCULAS E MINI-CALENDÁRIOS ==================== */

/* ==================== MAIÚSCULAS EM ELEMENTOS E CONVIDADOS (EXCETO EMAIL E PALAVRA-PASSE) ==================== */
    (function initUppercaseInputs() {
      const excludedIds = new Set([
        'elInputEmail',
        'elInputPassword',
        'guestInputEmail',
        'guestInputPassword',
        'loginEmailInput',
        'loginPasswordInput',
        'loginConfirmPasswordInput'
      ]);

      function isTargetUppercaseInput(el) {
        if (!el || excludedIds.has(el.id)) return false;
        const type = (el.type || '').toLowerCase();
        if (type === 'email' || type === 'password' || type === 'date' || type === 'hidden' || type === 'search' || type === 'url') {
          return false;
        }
        const insideElements = Boolean(el.closest && el.closest('#elementsModal'));
        const insideGuests = Boolean(el.closest && el.closest('#guestFormModal'));
        const insideChoice = Boolean(el.closest && el.closest('#choiceExtraField'));
        if (!insideElements && !insideGuests && !insideChoice) return false;
        return el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (!el.type || type === 'text'));
      }

      document.addEventListener('input', (e) => {
        const target = e.target;
        if (!isTargetUppercaseInput(target)) return;
        const start = target.selectionStart;
        const end = target.selectionEnd;
        const upper = target.value.toUpperCase();
        if (target.value !== upper) {
          target.value = upper;
          if (typeof start === 'number' && typeof end === 'number') {
            try { target.setSelectionRange(start, end); } catch (err) {}
          }
        }
      }, true);
    })();

    /* ==================== MINI-CALENDÁRIOS DO MENU ESCALA (DATA INICIAL E DATA FINAL OPCIONAL) ==================== */
    (function initScheduleMiniCalendars() {
      let startCalYear = null;
      let startCalMonth = null;
      let endCalYear = null;
      let endCalMonth = null;

      function ensureStartCalMonth() {
        const startInp = document.getElementById('scheduleStartDate');
        const refDate = parseDateISO((startInp && startInp.value) || appState.focusedDate || formatDateISO(new Date()));
        if (startCalYear === null || startCalMonth === null) {
          startCalYear = refDate.getFullYear();
          startCalMonth = refDate.getMonth();
        }
      }

      function ensureEndCalMonth() {
        const endInp = document.getElementById('scheduleEndDate');
        const startInp = document.getElementById('scheduleStartDate');
        const refDate = parseDateISO(
          (endInp && endInp.value) ||
          (startInp && startInp.value) ||
          appState.focusedDate ||
          formatDateISO(new Date())
        );
        if (endCalYear === null || endCalMonth === null) {
          endCalYear = refDate.getFullYear();
          endCalMonth = refDate.getMonth();
        }
      }

      function getPreviewShiftCodeForDate(elId, dateISO) {
        if (!elId || !dateISO) return '';
        const items = getDayItemsForElement(Number(elId), dateISO);
        if (!items || items.length === 0) return '';
        return items.map((it) => getShiftConfig(it.code).code).filter(Boolean).join('+');
      }

      function renderScheduleMiniCal(kind) {
        const isStart = kind === 'start';
        const container = document.getElementById(isStart ? 'scheduleStartMiniCalContainer' : 'scheduleEndMiniCalContainer');
        const dateInp = document.getElementById(isStart ? 'scheduleStartDate' : 'scheduleEndDate');
        const otherStartInp = document.getElementById('scheduleStartDate');
        const elSel = document.getElementById('scheduleElementSelect');
        if (!container || !dateInp || container.classList.contains('hidden')) return;

        if (isStart) ensureStartCalMonth();
        else ensureEndCalMonth();

        const year = isStart ? startCalYear : endCalYear;
        const monthIndex = isStart ? startCalMonth : endCalMonth;
        const selectedISO = dateInp.value || '';
        const startBoundaryISO = (!isStart && otherStartInp && otherStartInp.value) ? otherStartInp.value : '';
        const elId = elSel ? Number(elSel.value) : 0;
        const elObj = elId ? getElementById(elId) : null;

        const firstDay = new Date(year, monthIndex, 1);
        const startOffset = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

        let cellsHtml = '';
        for (let i = 0; i < startOffset; i++) {
          cellsHtml += `<div class="h-8"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
          const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const isBeforeStart = Boolean(!isStart && startBoundaryISO && dateISO < startBoundaryISO);
          const isSelected = Boolean(selectedISO && selectedISO === dateISO);
          const isStartMarker = Boolean(!isStart && startBoundaryISO && dateISO === startBoundaryISO);
          const shiftCodeTxt = elId ? getPreviewShiftCodeForDate(elId, dateISO) : '';

          let cls = 'h-8 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-tight transition ';
          if (isBeforeStart) {
            cls += 'bg-slate-900/40 text-slate-600 cursor-not-allowed';
          } else if (isSelected) {
            cls += isStart
              ? 'bg-emerald-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer'
              : 'bg-sky-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer';
          } else if (isStartMarker) {
            cls += 'bg-amber-400/90 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer';
          } else {
            cls += 'bg-slate-900/80 hover:bg-slate-800 text-slate-100 cursor-pointer border border-slate-800';
          }

          const subCls = (isSelected || isStartMarker) ? 'text-slate-950' : 'text-slate-400';

          cellsHtml += `<button type="button" data-date="${dateISO}" ${isBeforeStart ? 'disabled' : ''} class="sch-mini-day ${cls}">
            <span>${d}</span>
            <span class="text-[8px] font-black tracking-tighter ${subCls}">${shiftCodeTxt || '—'}</span>
          </button>`;
        }

        const headingTitle = isStart
          ? `Mini-Calendário • Data Inicial (${MONTH_NAMES[monthIndex]} ${year})`
          : `Mini-Calendário • Data Final Opcional (${MONTH_NAMES[monthIndex]} ${year})`;

        container.innerHTML = `
          <div class="bg-slate-950/95 border ${isStart ? 'border-emerald-500/40' : 'border-sky-500/40'} rounded-xl p-2.5 space-y-1.5">
            <div class="flex items-center justify-between gap-1">
              <button type="button" class="sch-cal-prev px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
              <span class="text-[10px] font-extrabold text-white">
                ${headingTitle}${elObj ? ` <span class="${isStart ? 'text-emerald-300' : 'text-sky-300'} font-semibold">• ${getFirstAndLastName(elObj.name)}</span>` : ''}
              </span>
              <button type="button" class="sch-cal-next px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
            </div>
            <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
              <div>S</div><div>T</div><div>Q</div><div>Q</div><div>S</div><div>S</div><div>D</div>
            </div>
            <div class="grid grid-cols-7 gap-0.5">
              ${cellsHtml}
            </div>
            <div class="flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-300 pt-0.5">
              <span>${selectedISO ? `Selecionada: <strong class="text-white">${formatDatePT(selectedISO)}</strong>` : (isStart ? 'Escolha o dia de início' : 'Opcional (vazio = 3 anos)')}</span>
              <div class="flex items-center gap-1.5">
                ${!isStart && selectedISO ? `<button type="button" class="sch-cal-clear-end px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-rose-300 font-bold">Remover Data</button>` : ''}
                <button type="button" class="sch-cal-close px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold">Fechar</button>
              </div>
            </div>
          </div>
        `;

        container.querySelector('.sch-cal-prev')?.addEventListener('click', () => {
          const prevD = new Date(year, monthIndex - 1, 1);
          if (isStart) {
            startCalYear = prevD.getFullYear();
            startCalMonth = prevD.getMonth();
          } else {
            endCalYear = prevD.getFullYear();
            endCalMonth = prevD.getMonth();
          }
          renderScheduleMiniCal(kind);
        });

        container.querySelector('.sch-cal-next')?.addEventListener('click', () => {
          const nextD = new Date(year, monthIndex + 1, 1);
          if (isStart) {
            startCalYear = nextD.getFullYear();
            startCalMonth = nextD.getMonth();
          } else {
            endCalYear = nextD.getFullYear();
            endCalMonth = nextD.getMonth();
          }
          renderScheduleMiniCal(kind);
        });

        container.querySelectorAll('.sch-mini-day:not([disabled])').forEach((dayBtn) => {
          dayBtn.addEventListener('click', () => {
            const pickedISO = dayBtn.dataset.date;
            dateInp.value = pickedISO;
            dateInp.dispatchEvent(new Event('change', { bubbles: true }));
            if (isStart && otherStartInp) {
              const endInp = document.getElementById('scheduleEndDate');
              if (endInp && endInp.value && endInp.value < pickedISO) {
                endInp.value = '';
                endInp.dispatchEvent(new Event('change', { bubbles: true }));
              }
            }
            renderScheduleMiniCal(kind);
            if (!isStart) {
              renderScheduleMiniCal('start');
            }
          });
        });

        container.querySelector('.sch-cal-clear-end')?.addEventListener('click', () => {
          dateInp.value = '';
          dateInp.dispatchEvent(new Event('change', { bubbles: true }));
          renderScheduleMiniCal(kind);
        });

        container.querySelector('.sch-cal-close')?.addEventListener('click', () => {
          container.classList.add('hidden');
        });
      }

      document.getElementById('btnToggleScheduleStartMiniCal')?.addEventListener('click', () => {
        const container = document.getElementById('scheduleStartMiniCalContainer');
        const endContainer = document.getElementById('scheduleEndMiniCalContainer');
        const startInp = document.getElementById('scheduleStartDate');
        if (!container) return;
        if (endContainer) endContainer.classList.add('hidden');
        container.classList.toggle('hidden');
        if (!container.classList.contains('hidden')) {
          const ref = parseDateISO((startInp && startInp.value) || appState.focusedDate || formatDateISO(new Date()));
          startCalYear = ref.getFullYear();
          startCalMonth = ref.getMonth();
          renderScheduleMiniCal('start');
        }
      });

      document.getElementById('btnToggleScheduleEndMiniCal')?.addEventListener('click', () => {
        const container = document.getElementById('scheduleEndMiniCalContainer');
        const startContainer = document.getElementById('scheduleStartMiniCalContainer');
        const endInp = document.getElementById('scheduleEndDate');
        const startInp = document.getElementById('scheduleStartDate');
        if (!container) return;
        if (startContainer) startContainer.classList.add('hidden');
        container.classList.toggle('hidden');
        if (!container.classList.contains('hidden')) {
          const ref = parseDateISO((endInp && endInp.value) || (startInp && startInp.value) || appState.focusedDate || formatDateISO(new Date()));
          endCalYear = ref.getFullYear();
          endCalMonth = ref.getMonth();
          renderScheduleMiniCal('end');
        }
      });

      document.getElementById('scheduleStartDate')?.addEventListener('change', (e) => {
        if (e.target.value) {
          const d = parseDateISO(e.target.value);
          startCalYear = d.getFullYear();
          startCalMonth = d.getMonth();
        }
        renderScheduleMiniCal('start');
        renderScheduleMiniCal('end');
      });

      document.getElementById('scheduleEndDate')?.addEventListener('change', (e) => {
        if (e.target.value) {
          const d = parseDateISO(e.target.value);
          endCalYear = d.getFullYear();
          endCalMonth = d.getMonth();
        }
        renderScheduleMiniCal('end');
      });

      document.getElementById('scheduleElementSelect')?.addEventListener('change', () => {
        renderScheduleMiniCal('start');
        renderScheduleMiniCal('end');
      });

      document.getElementById('btnClearScheduleEndDate')?.addEventListener('click', () => {
        renderScheduleMiniCal('end');
      });
    })();

  
    /* ==================== ADMIN (NÍVEL 1) ESCALAS, PROCURA & MINI-CALENDÁRIO TROCAS CERTAS ==================== */
    (function initScheduleSearchAndCertasMiniCal() {
      let certasCalYear = null;
      let certasCalMonth = null;

      /* --- 1. Campo de procura de Elementos no início do Menu Escala --- */
      function normalizeSearchText(txt) {
        return String(txt || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();
      }

      function applyScheduleElementSearchFilter() {
        const searchInp = document.getElementById('scheduleElementSearchInput');
        const clearBtn = document.getElementById('btnClearScheduleElementSearch');
        const filterSel = document.getElementById('scheduleFilterElementSelect');
        const formSel = document.getElementById('scheduleElementSelect');
        if (!searchInp) return;

        const q = normalizeSearchText(searchInp.value);
        if (clearBtn) clearBtn.classList.toggle('hidden', !q);

        const matchesQuery = (el) => {
          if (!q) return true;
          const hay = normalizeSearchText(`${el.scaleNum || ''} ${el.name || ''} ${el.scaleName || ''} ${el.category || ''} ${el.srh || ''}`);
          return hay.includes(q);
        };

        if (filterSel) {
          const orderedHeader = getHeaderOrderedElements();
          const filteredHeader = orderedHeader.filter(matchesQuery);
          const prevFilterVal = filterSel.value;
          if (filteredHeader.length === 0) {
            filterSel.innerHTML = `<option value="">Nenhum elemento encontrado</option>`;
            filterSel.disabled = true;
          } else {
            filterSel.disabled = false;
            filterSel.innerHTML = filteredHeader.map((el) =>
              `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
            ).join('');
            const chosen = filteredHeader.some((e) => String(e.id) === prevFilterVal)
              ? prevFilterVal
              : String(filteredHeader[0].id);
            filterSel.value = chosen;
            scheduleFilterElementId = Number(chosen);
          }
          renderAssignedSchedulesList();
        }

        if (formSel && !formSel.disabled) {
          const allOrdered = getAllOrderedElements();
          const filteredAll = allOrdered.filter(matchesQuery);
          const prevFormVal = formSel.value;
          if (filteredAll.length === 0) {
            formSel.innerHTML = `<option value="">-- Nenhum elemento corresponde à pesquisa --</option>`;
            formSel.value = '';
          } else {
            formSel.innerHTML =
              (filteredAll.length === 1 && q ? '' : `<option value="">-- Selecione o Elemento (${filteredAll.length}) --</option>`) +
              filteredAll.map((el) =>
                `<option value="${el.id}">${el.scaleNum ? `[${el.scaleNum}] ` : ''}${getFirstAndLastName(el.name)}${el.category ? ` — ${el.category}` : ''}</option>`
              ).join('');
            if (filteredAll.some((e) => String(e.id) === prevFormVal)) {
              formSel.value = prevFormVal;
            } else if (filteredAll.length === 1 && q) {
              formSel.value = String(filteredAll[0].id);
              formSel.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
              formSel.value = '';
            }
          }
          updateScheduleApplyButtonState();
        }
      }

      document.getElementById('scheduleElementSearchInput')?.addEventListener('input', applyScheduleElementSearchFilter);
      document.getElementById('btnClearScheduleElementSearch')?.addEventListener('click', () => {
        const searchInp = document.getElementById('scheduleElementSearchInput');
        if (searchInp) {
          searchInp.value = '';
          applyScheduleElementSearchFilter();
          searchInp.focus();
        }
      });

      const origOpenScheduleModal = window.openScheduleModal;
      if (typeof origOpenScheduleModal === 'function') {
        window.openScheduleModal = function (...args) {
          const res = origOpenScheduleModal.apply(this, args);
          const searchInp = document.getElementById('scheduleElementSearchInput');
          const clearBtn = document.getElementById('btnClearScheduleElementSearch');
          if (searchInp) searchInp.value = '';
          if (clearBtn) clearBtn.classList.add('hidden');
          if (isAdmin()) {
            const sel = document.getElementById('scheduleElementSelect');
            if (sel) sel.disabled = false;
            updateScheduleApplyButtonState();
          }
          return res;
        };
      }

      /* --- 2. Mini-Calendário das Trocas Certas (dias verdes elegíveis) --- */
      function getPreferredElementForCertas() {
        const prefId = appState.preferredElementId ? Number(appState.preferredElementId) : getCurrentUserId();
        if (prefId) {
          const prefEl = getElementById(prefId);
          if (prefEl) return prefEl;
        }
        const selA = document.getElementById('swapElA');
        if (selA && selA.value) {
          const elA = getElementById(Number(selA.value));
          if (elA) return elA;
        }
        return appState.elements[0] || null;
      }

      // Verifica se um elemento tem qualquer Troca Certa (aprovada ou pendente) no intervalo [rangeStart, rangeEnd]
      function hasCertaSwapInRangeForElement(elId, rangeStart, rangeEnd) {
        const idNum = Number(elId);
        if (!idNum || !rangeStart) return false;
        const endCheck = (rangeEnd && rangeEnd >= rangeStart) ? rangeEnd : rangeStart;
        return (appState.swapRules || []).some((rule) => {
          if (!rule || rule.status === 'rejected') return false;
          if (rule.category !== 'certas') return false;
          const isParticipant = Number(rule.elA) === idNum || Number(rule.elB) === idNum || Number(rule.elC) === idNum;
          if (!isParticipant) return false;
          return rangesOverlap(rangeStart, endCheck, rule.startDate, rule.endDate);
        });
      }

      function getCertasCompatibleNormalCodes(subType = activeCertasSubType) {
        return subType === '1_2' ? new Set(['T0', 'T1']) : new Set(['T1', 'T2']);
      }

      // Verifica se um elemento tem Troca Normal com outros elementos no dia (ou no intervalo se definido).
      // Se `allowedCodesSet` for passado, devolve `true` apenas quando existir uma Troca Normal INCOMPATÍVEL.
      function hasNormalSwapOnDateOrRangeForElement(elId, dateISO, endDateISO = '', allowedCodesSet = null) {
        const idNum = Number(elId);
        if (!idNum || !dateISO) return false;
        const endCheck = (endDateISO && endDateISO >= dateISO) ? endDateISO : dateISO;

        return (appState.swapRules || []).some((rule) => {
          if (!rule || rule.status === 'rejected') return false;
          if (rule.category !== 'normal') return false;

          const involved = new Set();
          if (Number(rule.el1) > 0) involved.add(Number(rule.el1));
          if (Number(rule.el2) > 0) involved.add(Number(rule.el2));
          if (Array.isArray(rule.targetIds)) {
            rule.targetIds.forEach((tid) => { if (Number(tid) > 0) involved.add(Number(tid)); });
          }
          if (Array.isArray(rule.acceptedBy)) {
            rule.acceptedBy.forEach((acc) => { if (acc && Number(acc.elementId) > 0) involved.add(Number(acc.elementId)); });
          }
          if (!involved.has(idNum)) return false;

          const matchedShiftRaws = [];
          if (rule.startDate && rule.startDate >= dateISO && rule.startDate <= endCheck) {
            matchedShiftRaws.push(rule.shiftCode1 || rule.shiftCode || '');
          }
          if (rule.endDate && rule.endDate >= dateISO && rule.endDate <= endCheck) {
            matchedShiftRaws.push(rule.shiftCode2 || rule.shiftCode || '');
          }
          if (Array.isArray(rule.acceptedBy)) {
            rule.acceptedBy.forEach((acc) => {
              if (acc && acc.endDate && acc.endDate >= dateISO && acc.endDate <= endCheck) {
                matchedShiftRaws.push(acc.shiftCode2 || '');
              }
            });
          }

          if (matchedShiftRaws.length === 0) return false;
          if (!(allowedCodesSet instanceof Set)) return true;

          return matchedShiftRaws.some((rawShift) => {
            const codes = typeof parseShiftCodesList === 'function'
              ? parseShiftCodesList(rawShift)
              : String(rawShift || '').split('+').map((c) => c.split('|')[0].trim().toUpperCase()).filter(Boolean);
            return codes.length === 0 || !codes.every((c) => allowedCodesSet.has(c));
          });
        });
      }

      function hasScheduleOrFolgaForCertasOnDate(elementId, dateISO) {
        const elId = Number(elementId);
        if (!elId || !dateISO) return false;
        if (typeof getManualItemsForElement === 'function') {
          const manual = getManualItemsForElement(elId, dateISO);
          if (manual !== null) {
            const hasAbsence = manual.some((it) => typeof isAbsenceScheduleCode === 'function' && isAbsenceScheduleCode(it.code));
            if (hasAbsence) return false;
            const hasFolgaOrWork = manual.some((it) => {
              const c = String((it && it.code) || '').trim().toUpperCase();
              return c === 'F' || (typeof WORK_SHIFT_CODES !== 'undefined' && WORK_SHIFT_CODES.includes(c));
            });
            if (hasFolgaOrWork || manual.length === 0) return true;
          }
        }
        return typeof hasLaunchedScheduleCoveringDate === 'function' && hasLaunchedScheduleCoveringDate(elId, dateISO);
      }

      // Obtém o turno base (T0, T1 ou T3) de um elemento no dia, garantindo ausência de férias/faltas/trocas
      function getPureCertasCandidateShiftOnDate(elId, dateISO, endDateISO = '') {
        const idNum = Number(elId);
        if (!idNum || !dateISO) return null;

        if (hasCertaSwapInRangeForElement(idNum, dateISO, endDateISO)) return null;
        const allowedNormalCodes = getCertasCompatibleNormalCodes(activeCertasSubType);
        if (hasNormalSwapOnDateOrRangeForElement(idNum, dateISO, endDateISO, allowedNormalCodes)) return null;

        const abs = getAbsenceScheduleOnDate(idNum, dateISO);
        if (abs && abs.code !== 'F') return null;

        if (!hasScheduleOrFolgaForCertasOnDate(idNum, dateISO)) return null;
        const rawCode = getLaunchedShiftCodeOnDate(idNum, dateISO);
        if (!rawCode) return null;

        const code = String(rawCode).trim().toUpperCase();
        if (code !== 'T0' && code !== 'T1' && code !== 'T3') return null;

        return code;
      }

      function checkCertasEligibilityForPreferredOnDate(prefElId, dateISO, endDateISO = '') {
        const prefId = Number(prefElId);
        if (!prefId || !dateISO) return { ok: false, prefShift: null, partners: [] };

        const prefShift = getPureCertasCandidateShiftOnDate(prefId, dateISO, endDateISO);
        if (!prefShift) return { ok: false, prefShift: null, partners: [] };

        const neededShifts = ['T0', 'T1', 'T3'].filter((s) => s !== prefShift);
        const shift1Need = neededShifts[0];
        const shift2Need = neededShifts[1];

        const group1 = [];
        const group2 = [];

        (appState.elements || []).forEach((el) => {
          const cid = Number(el.id);
          if (cid === prefId) return;
          const cShift = getPureCertasCandidateShiftOnDate(cid, dateISO, endDateISO);
          if (cShift === shift1Need) group1.push({ el, shift: cShift });
          else if (cShift === shift2Need) group2.push({ el, shift: cShift });
        });

        if (group1.length === 0 || group2.length === 0) {
          return { ok: false, prefShift, partners: [] };
        }

        return {
          ok: true,
          prefShift,
          partners: [group1[0], group2[0]],
          allGroup1: group1,
          allGroup2: group2
        };
      }

      function isCertasPanelActive() {
        const certasPanel = document.getElementById('certasSwapsPanel');
        const swapsModal = document.getElementById('swapsModal');
        const isCertasBtnActive = document.getElementById('btnCategoryCertas')?.className.includes('border-amber-400');
        return Boolean(
          swapsModal && !swapsModal.classList.contains('hidden') &&
          certasPanel && !certasPanel.classList.contains('hidden') &&
          isCertasBtnActive
        );
      }

      let certasEndCalYear = null;
      let certasEndCalMonth = null;

      function syncCertasMiniCalButtonVisibility() {
        const startMiniBtn = document.getElementById('btnToggleMenuTrocaMiniCal');
        const endMiniBtn = document.getElementById('btnToggleMenuDestrocaMiniCal');
        const swapStartContainer = document.getElementById('menuSwapStartMiniCalContainer');
        const swapEndContainer = document.getElementById('menuSwapEndMiniCalContainer');
        const certasExtraContainer = document.getElementById('certasStartMiniCalContainer');
        if (certasExtraContainer) certasExtraContainer.classList.add('hidden');

        if (!startMiniBtn) return;

        if (isCertasPanelActive()) {
          startMiniBtn.classList.remove('hidden');
          startMiniBtn.textContent = '📅 Mini-Calendário';
          startMiniBtn.title = 'Abrir/fechar Mini-Calendário da Data Inicial (dias verdes elegíveis)';
          if (endMiniBtn) {
            endMiniBtn.classList.remove('hidden');
            endMiniBtn.textContent = '📅 Data Final';
            endMiniBtn.title = 'Escolher Data Final nos dias posteriores à Data Inicial';
          }
          const startInp = document.getElementById('swapStartDate');
          const endInp = document.getElementById('swapEndDate');
          if (endInp) {
            endInp.min = (startInp && startInp.value) ? addDaysISO(startInp.value, 1) : '';
          }
        } else {
          startMiniBtn.textContent = '📅 Calendário';
          startMiniBtn.title = '';
          if (endMiniBtn) {
            endMiniBtn.classList.remove('hidden');
            endMiniBtn.textContent = '📅 Calendário';
            endMiniBtn.title = '';
          }
          const endInp = document.getElementById('swapEndDate');
          if (endInp) endInp.min = '';
          if (swapStartContainer && swapStartContainer.dataset.certasMode === '1') {
            swapStartContainer.classList.add('hidden');
            swapStartContainer.dataset.certasMode = '';
          }
          if (swapEndContainer && swapEndContainer.dataset.certasMode === '1') {
            swapEndContainer.classList.add('hidden');
            swapEndContainer.dataset.certasMode = '';
          }
        }
      }

      // Verifica se todos os dias no intervalo [startISO, endISO] estão livres de conflitos e com escalas válidas para os 3 elementos
      function isCertasRangeCleanForTrio(prefId, startISO, endISO) {
        if (!prefId || !startISO || !endISO || endISO <= startISO) return false;
        const startCheck = checkCertasEligibilityForPreferredOnDate(prefId, startISO, startISO);
        if (!startCheck.ok) return false;

        // Identifica os 3 elementos (preferencial + os 2 parceiros do dia inicial, ou os selecionados em A/B/C se válidos)
        const selA = Number(document.getElementById('swapElA')?.value || 0);
        const selB = Number(document.getElementById('swapElB')?.value || 0);
        const selC = Number(document.getElementById('swapElC')?.value || 0);
        let trioIds = [];
        if (selA > 0 && selB > 0 && selC > 0 && new Set([selA, selB, selC]).size === 3 && [selA, selB, selC].includes(prefId)) {
          trioIds = [selA, selB, selC];
        } else {
          trioIds = [prefId, ...startCheck.partners.map((p) => Number(p.el.id))];
        }

        const allowedNormalCodes = getCertasCompatibleNormalCodes(activeCertasSubType);
        const totalDays = diffDays(startISO, endISO);
        for (let offset = 0; offset <= totalDays; offset++) {
          const curISO = addDaysISO(startISO, offset);
          for (const memberId of trioIds) {
            if (hasCertaSwapInRangeForElement(memberId, curISO, curISO)) return false;
            if (hasNormalSwapOnDateOrRangeForElement(memberId, curISO, curISO, allowedNormalCodes)) return false;
            const abs = getAbsenceScheduleOnDate(memberId, curISO);
            if (abs && abs.code !== 'F') return false;
            if (!hasScheduleOrFolgaForCertasOnDate(memberId, curISO)) return false;
          }
        }
        return true;
      }

      function isCertasEndDateEligible(startISO, candidateEndISO, prefId = null) {
        if (!startISO || !candidateEndISO || candidateEndISO <= startISO) return false;

        const totalDays = diffDays(startISO, candidateEndISO) + 1;
        if (totalDays < 2) return false;

        if (activeCertasSubType === '1_2') {
          // Trocas 1/2: blocos de 2 dias (termina no 2.º dia, 4.º dia, 6.º dia, etc.)
          if (totalDays % 2 !== 0) return false;
        } else if (activeCertasSubType === '2_4') {
          // Trocas 2/4: ciclos de 6 dias (termina sempre no 6.º dia de cada ciclo)
          if (totalDays % 6 !== 0) return false;
        } else {
          return false;
        }

        const resolvedPrefId = Number(prefId || (getPreferredElementForCertas() && getPreferredElementForCertas().id) || 0);
        if (!resolvedPrefId) return false;

        return isCertasRangeCleanForTrio(resolvedPrefId, startISO, candidateEndISO);
      }
      window.isCertasEndDateEligible = isCertasEndDateEligible;
      window.IsCertasEndDataEligible = isCertasEndDateEligible;

      function renderCertasEndMiniCalendar() {
        const container = document.getElementById('menuSwapEndMiniCalContainer');
        const startInp = document.getElementById('swapStartDate');
        const endInp = document.getElementById('swapEndDate');
        if (!container || !endInp) return;

        if (!isCertasPanelActive()) {
          if (container.dataset.certasMode === '1') {
            container.classList.add('hidden');
            container.dataset.certasMode = '';
          }
          return;
        }
        if (container.classList.contains('hidden')) return;

        container.dataset.certasMode = '1';
        const startISO = (startInp && startInp.value) ? startInp.value : '';
        const selectedEndISO = endInp.value || '';
        const prefEl = getPreferredElementForCertas();
        const prefId = prefEl ? Number(prefEl.id) : 0;

        const baseISO = selectedEndISO || (startISO ? addDaysISO(startISO, 1) : (appState.focusedDate || formatDateISO(new Date())));
        const refDate = parseDateISO(baseISO);
        if (certasEndCalYear === null || certasEndCalMonth === null) {
          certasEndCalYear = refDate.getFullYear();
          certasEndCalMonth = refDate.getMonth();
        }

        const year = certasEndCalYear;
        const monthIndex = certasEndCalMonth;
        const firstDay = new Date(year, monthIndex, 1);
        const startOffset = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

        let eligibleEndCount = 0;
        let cellsHtml = '';
        for (let i = 0; i < startOffset; i++) {
          cellsHtml += `<div class="h-8"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
          const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const isStartDay = Boolean(startISO && dateISO === startISO);
          const isPosterior = Boolean(startISO && dateISO > startISO);

          const isEligibleEnd = isPosterior ? isCertasEndDateEligible(startISO, dateISO, prefId) : false;
          if (isEligibleEnd) eligibleEndCount++;

          const isSelected = Boolean(selectedEndISO && dateISO === selectedEndISO && isEligibleEnd);

          let cls = 'h-8 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-tight transition ';
          if (isSelected) {
            cls += 'bg-sky-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer shadow';
          } else if (isStartDay) {
            cls += 'bg-amber-400 text-slate-950 font-extrabold ring-1 ring-amber-200 cursor-not-allowed';
          } else if (isEligibleEnd) {
            cls += 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shadow-xs';
          } else {
            cls += 'bg-slate-900/50 text-slate-600 cursor-not-allowed';
          }

          const titleAttr = !startISO
            ? 'Selecione primeiro a Data Inicial (dia verde)'
            : (isStartDay
              ? `Data Inicial (${formatDatePT(startISO)}) — escolha um dia posterior`
              : (isEligibleEnd
                ? `Definir Data Final: ${formatDatePT(dateISO)}`
                : (isPosterior
                  ? (activeCertasSubType === '1_2'
                      ? 'Indisponível (Trocas 1/2 terminam a cada 2 dias, sem Férias/Falta/sem escala)'
                      : 'Indisponível (Trocas 2/4 terminam no 6.º dia de cada ciclo, sem Férias/Falta/sem escala)')
                  : 'Indisponível (tem de ser posterior à Data Inicial)')));

          cellsHtml += `<button type="button" data-date="${dateISO}" data-can-end="${isEligibleEnd ? '1' : '0'}" title="${titleAttr.replace(/"/g, '&quot;')}" class="certas-end-mini-day ${cls}">
            <span>${d}</span>
            ${isStartDay ? '<span class="text-[7px] font-black uppercase">Início</span>' : ''}
          </button>`;
        }

        const rawChips = !startISO ? [] : (activeCertasSubType === '1_2'
          ? [
              { label: '2 dias (1 bloco)', iso: addDaysISO(startISO, 1) },
              { label: '4 dias (2 blocos)', iso: addDaysISO(startISO, 3) },
              { label: '6 dias (1 ciclo)', iso: addDaysISO(startISO, 5) }
            ]
          : [
              { label: '+1 Ciclo (6d)', iso: addDaysISO(startISO, 5) },
              { label: '+2 Ciclos (12d)', iso: addDaysISO(startISO, 11) },
              { label: '+4 Ciclos (24d)', iso: addDaysISO(startISO, 23) }
            ]);
        const quickChipsHtml = !startISO ? '' : rawChips.filter((q) => isCertasEndDateEligible(startISO, q.iso, prefId)).map((q) => `
          <button type="button" data-quick-end="${q.iso}"
            class="certas-end-quick-btn px-2 py-0.5 rounded bg-slate-800 hover:bg-sky-600/40 border border-slate-600 hover:border-sky-400 text-[9px] font-bold text-sky-200 transition">
            ${q.label} (${formatDatePT(q.iso).slice(0, 5)})
          </button>
        `).join('');

        container.innerHTML = `
          <div class="bg-slate-950/95 border border-sky-500/45 rounded-xl p-2.5 space-y-1.5">
            <div class="flex items-center justify-between gap-1">
              <button type="button" class="certas-end-cal-prev px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
              <span class="text-[10px] font-extrabold text-white truncate">
                Data Final (após ${startISO ? formatDatePT(startISO) : 'Data Inicial'}) • ${MONTH_NAMES[monthIndex]} ${year}
              </span>
              <button type="button" class="certas-end-cal-next px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
            </div>
            ${quickChipsHtml ? `<div class="flex flex-wrap items-center gap-1 pt-0.5">${quickChipsHtml}</div>` : ''}
            <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
              <div>S</div><div>T</div><div>Q</div><div>Q</div><div>S</div><div>S</div><div>D</div>
            </div>
            <div class="grid grid-cols-7 gap-0.5">
              ${cellsHtml}
            </div>
            <div class="flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-300 pt-0.5">
              <span class="inline-flex items-center gap-1">
                <span class="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block"></span> Início
                <span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block ml-1.5"></span> Dias finais elegíveis (${eligibleEndCount})
              </span>
              <div class="flex items-center gap-1">
                <button type="button" class="certas-end-cal-back-start px-1.5 py-0.5 rounded bg-emerald-950/90 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 font-bold">📅 Data Inicial</button>
                <button type="button" class="certas-end-cal-close px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold">Fechar</button>
              </div>
            </div>
          </div>
        `;

        container.querySelector('.certas-end-cal-prev')?.addEventListener('click', () => {
          const prevD = new Date(year, monthIndex - 1, 1);
          certasEndCalYear = prevD.getFullYear();
          certasEndCalMonth = prevD.getMonth();
          renderCertasEndMiniCalendar();
        });

        container.querySelector('.certas-end-cal-next')?.addEventListener('click', () => {
          const nextD = new Date(year, monthIndex + 1, 1);
          certasEndCalYear = nextD.getFullYear();
          certasEndCalMonth = nextD.getMonth();
          renderCertasEndMiniCalendar();
        });

        container.querySelectorAll('.certas-end-mini-day[data-can-end="1"]').forEach((dayBtn) => {
          dayBtn.addEventListener('click', () => {
            const pickedEnd = dayBtn.dataset.date;
            endInp.value = pickedEnd;
            endInp.dispatchEvent(new Event('change', { bubbles: true }));
            renderCertasEndMiniCalendar();
          });
        });

        container.querySelectorAll('.certas-end-quick-btn').forEach((qBtn) => {
          qBtn.addEventListener('click', () => {
            const qIso = qBtn.dataset.quickEnd;
            if (!qIso) return;
            const dObj = parseDateISO(qIso);
            certasEndCalYear = dObj.getFullYear();
            certasEndCalMonth = dObj.getMonth();
            endInp.value = qIso;
            endInp.dispatchEvent(new Event('change', { bubbles: true }));
            renderCertasEndMiniCalendar();
          });
        });

        container.querySelector('.certas-end-cal-back-start')?.addEventListener('click', () => {
          container.classList.add('hidden');
          container.dataset.certasMode = '';
          const startContainer = document.getElementById('menuSwapStartMiniCalContainer');
          const startInpEl = document.getElementById('swapStartDate');
          if (startContainer) {
            startContainer.dataset.certasMode = '1';
            startContainer.classList.remove('hidden');
            const ref = parseDateISO((startInpEl && startInpEl.value) || appState.focusedDate || formatDateISO(new Date()));
            certasCalYear = ref.getFullYear();
            certasCalMonth = ref.getMonth();
            renderCertasStartMiniCalendar();
          }
          syncCertasMiniCalButtonVisibility();
        });

        container.querySelector('.certas-end-cal-close')?.addEventListener('click', () => {
          container.classList.add('hidden');
          container.dataset.certasMode = '';
          syncCertasMiniCalButtonVisibility();
        });
      }

      function moveEndDateMonthToStartMonth(startDateISO) {
        if (!startDateISO) return;
        const endInp = document.getElementById('swapEndDate');
        if (!endInp) return;

        const minEndISO = addDaysISO(startDateISO, 1);
        endInp.min = minEndISO;

        if (endInp.value && endInp.value <= startDateISO) {
          endInp.value = '';
          endInp.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const refForEnd = parseDateISO(endInp.value || minEndISO);
        certasEndCalYear = refForEnd.getFullYear();
        certasEndCalMonth = refForEnd.getMonth();
      }

      function getHistoricalCertasPartnerIds(prefElId) {
        const prefId = Number(prefElId);
        if (!prefId) return new Set();
        const partnerCounts = new Map();
        const pastCertas = (appState.swapRules || [])
          .filter((r) => r && r.category === 'certas' && r.status !== 'rejected')
          .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));

        pastCertas.forEach((rule, idx) => {
          const trio = [Number(rule.elA), Number(rule.elB), Number(rule.elC)].filter((n) => n > 0);
          if (!trio.includes(prefId)) return;
          const weight = idx === 0 ? 100 : 1;
          trio.forEach((pid) => {
            if (pid !== prefId) {
              partnerCounts.set(pid, (partnerCounts.get(pid) || 0) + weight);
            }
          });
        });

        return new Set(
          Array.from(partnerCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([pid]) => pid)
        );
      }

      function autoAssignTrioToCertasSelectors(prefEl, checkResult) {
        if (!prefEl || !checkResult || !checkResult.ok) return;

        const prefId = Number(prefEl.id);
        const histPartnerIds = getHistoricalCertasPartnerIds(prefId);

        if (histPartnerIds.size === 0) {
          return;
        }

        const g1 = Array.isArray(checkResult.allGroup1) && checkResult.allGroup1.length > 0
          ? checkResult.allGroup1
          : [checkResult.partners[0]];
        const g2 = Array.isArray(checkResult.allGroup2) && checkResult.allGroup2.length > 0
          ? checkResult.allGroup2
          : [checkResult.partners[1]];

        const chosenP1 = g1.find((p) => histPartnerIds.has(Number(p.el.id))) || null;
        const chosenP2 = g2.find((p) => histPartnerIds.has(Number(p.el.id))) || null;

        if (!chosenP1 && !chosenP2) return;

        const byShift = {
          [checkResult.prefShift]: prefEl
        };
        if (chosenP1) byShift[chosenP1.shift] = chosenP1.el;
        if (chosenP2) byShift[chosenP2.shift] = chosenP2.el;

        const reqA = getCertasRequiredShiftForSlot('A');
        const reqB = getCertasRequiredShiftForSlot('B');
        const reqC = getCertasRequiredShiftForSlot('C');

        const selA = document.getElementById('swapElA');
        const selB = document.getElementById('swapElB');
        const selC = document.getElementById('swapElC');

        if (reqA && reqB && reqC && selA && selB && selC) {
          if (byShift[reqA] && Array.from(selA.options).some((o) => Number(o.value) === Number(byShift[reqA].id))) {
            selA.value = String(byShift[reqA].id);
          }
          if (byShift[reqB] && Array.from(selB.options).some((o) => Number(o.value) === Number(byShift[reqB].id))) {
            selB.value = String(byShift[reqB].id);
          }
          if (byShift[reqC] && Array.from(selC.options).some((o) => Number(o.value) === Number(byShift[reqC].id))) {
            selC.value = String(byShift[reqC].id);
          }
          updateSwapButtonsDisabledState();
        }
      }

      function renderCertasStartMiniCalendar() {
        const container = document.getElementById('menuSwapStartMiniCalContainer');
        const startInp = document.getElementById('swapStartDate');
        const endInp = document.getElementById('swapEndDate');
        if (!container || !startInp) return;

        if (!isCertasPanelActive()) {
          if (container.dataset.certasMode === '1') {
            container.classList.add('hidden');
            container.dataset.certasMode = '';
          }
          return;
        }
        if (container.classList.contains('hidden')) return;

        container.dataset.certasMode = '1';

        const refDate = parseDateISO(startInp.value || appState.focusedDate || formatDateISO(new Date()));
        if (certasCalYear === null || certasCalMonth === null) {
          certasCalYear = refDate.getFullYear();
          certasCalMonth = refDate.getMonth();
        }

        const year = certasCalYear;
        const monthIndex = certasCalMonth;
        const selectedISO = startInp.value || '';
        const selectedEndISO = (endInp && endInp.value) ? endInp.value : '';
        const prefEl = getPreferredElementForCertas();
        const prefId = prefEl ? Number(prefEl.id) : 0;

        const firstDay = new Date(year, monthIndex, 1);
        const startOffset = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

        let eligibleCount = 0;
        let cellsHtml = '';
        for (let i = 0; i < startOffset; i++) {
          cellsHtml += `<div class="h-9"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
          const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const endForCheck = (selectedEndISO && selectedEndISO >= dateISO) ? selectedEndISO : dateISO;
          const check = prefId ? checkCertasEligibilityForPreferredOnDate(prefId, dateISO, endForCheck) : { ok: false, prefShift: null, partners: [] };
          const canDo = check.ok;
          if (canDo) eligibleCount++;
          const isSelected = Boolean(selectedISO && selectedISO === dateISO);

          const prefShiftLabel = check.prefShift ? getShiftConfig(check.prefShift).code : '';
          const partnersLabel = canDo
            ? check.partners.map((p) => `${formatElementScaleNameOnly(p.el)}(${getShiftConfig(p.shift).code})`).join('+')
            : '';

          let cls = 'h-9 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-tight px-0.5 transition ';
          let subCls = 'text-slate-400';

          if (isSelected && canDo) {
            cls += 'bg-emerald-400 text-slate-950 font-extrabold ring-2 ring-amber-300 cursor-pointer shadow';
            subCls = 'text-slate-950';
          } else if (isSelected) {
            cls += 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer shadow';
            subCls = 'text-slate-950';
          } else if (canDo) {
            cls += 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shadow-xs';
            subCls = 'text-emerald-950';
          } else {
            cls += 'bg-slate-900/50 text-slate-600 cursor-not-allowed';
          }

          const titleAttr = canDo
            ? `Elegível: ${prefEl ? getFirstAndLastName(prefEl.name) : 'Pref.'} (${prefShiftLabel}) + ${partnersLabel}`
            : 'Dia não elegível (requer T0, T1 e T3 distribuídos pelos 3 elementos, sem Trocas Certas nem Trocas Normais)';

          cellsHtml += `<button type="button" data-date="${dateISO}" data-can-certas="${canDo ? '1' : '0'}" title="${titleAttr.replace(/"/g, '&quot;')}" class="certas-mini-day ${cls}">
            <span>${d}${prefShiftLabel ? ` <span class="text-[8px] font-black">${prefShiftLabel}</span>` : ''}</span>
            <span class="w-full truncate text-center text-[7px] font-black tracking-tighter ${subCls}">${canDo ? partnersLabel : '—'}</span>
          </button>`;
        }

        container.innerHTML = `
          <div class="bg-slate-950/95 border border-emerald-500/45 rounded-xl p-2.5 space-y-1.5">
            <div class="flex items-center justify-between gap-1">
              <button type="button" class="certas-cal-prev px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
              <span class="text-[10px] font-extrabold text-white truncate">
                Data Inicial (1/2 e 2/4) • ${MONTH_NAMES[monthIndex]} ${year}${prefEl ? ` <span class="text-emerald-300 font-semibold">• ${getFirstAndLastName(prefEl.name)}</span>` : ''}
              </span>
              <button type="button" class="certas-cal-next px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
            </div>
            <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
              <div>S</div><div>T</div><div>Q</div><div>Q</div><div>S</div><div>S</div><div>D</div>
            </div>
            <div class="grid grid-cols-7 gap-0.5">
              ${cellsHtml}
            </div>
            <div class="flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-300 pt-0.5">
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Elegível T0+T1+T3 (${eligibleCount} dia(s))</span>
              <button type="button" class="certas-cal-close px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold">Fechar</button>
            </div>
          </div>
        `;

        container.querySelector('.certas-cal-prev')?.addEventListener('click', () => {
          const prevD = new Date(year, monthIndex - 1, 1);
          certasCalYear = prevD.getFullYear();
          certasCalMonth = prevD.getMonth();
          renderCertasStartMiniCalendar();
        });

        container.querySelector('.certas-cal-next')?.addEventListener('click', () => {
          const nextD = new Date(year, monthIndex + 1, 1);
          certasCalYear = nextD.getFullYear();
          certasCalMonth = nextD.getMonth();
          renderCertasStartMiniCalendar();
        });

        container.querySelectorAll('.certas-mini-day[data-can-certas="1"]').forEach((dayBtn) => {
          dayBtn.addEventListener('click', () => {
            const pickedISO = dayBtn.dataset.date;
            startInp.value = pickedISO;
            if (typeof refreshCertasElementSelectors === 'function') {
              refreshCertasElementSelectors();
            }
            startInp.dispatchEvent(new Event('change', { bubbles: true }));
            moveEndDateMonthToStartMonth(pickedISO);
            const endCheck = (endInp && endInp.value && endInp.value > pickedISO) ? endInp.value : pickedISO;
            const check = prefId ? checkCertasEligibilityForPreferredOnDate(prefId, pickedISO, endCheck) : null;
            setTimeout(() => {
              if (check && check.ok) autoAssignTrioToCertasSelectors(prefEl, check);
              container.classList.add('hidden');
              container.dataset.certasMode = '';
              const endContainer = document.getElementById('menuSwapEndMiniCalContainer');
              if (endContainer) {
                endContainer.dataset.certasMode = '1';
                endContainer.classList.remove('hidden');
                const nextRef = parseDateISO((endInp && endInp.value && endInp.value > pickedISO) ? endInp.value : addDaysISO(pickedISO, 1));
                certasEndCalYear = nextRef.getFullYear();
                certasEndCalMonth = nextRef.getMonth();
                renderCertasEndMiniCalendar();
              }
            }, 0);
          });
        });

        container.querySelector('.certas-cal-close')?.addEventListener('click', () => {
          container.classList.add('hidden');
          container.dataset.certasMode = '';
          syncCertasMiniCalButtonVisibility();
        });
      }

      document.getElementById('btnToggleMenuTrocaMiniCal')?.addEventListener('click', () => {
        if (!isCertasPanelActive()) {
          const startBox = document.getElementById('menuSwapStartMiniCalContainer');
          const endBox = document.getElementById('menuSwapEndMiniCalContainer');
          if (!startBox) return;
          if (endBox) endBox.classList.add('hidden');
          startBox.classList.toggle('hidden');
          if (!startBox.classList.contains('hidden')) {
            const curVal = document.getElementById('swapStartDate')?.value;
            const base = curVal ? parseDateISO(curVal) : new Date();
            menuTrocaCalYear = base.getFullYear();
            menuTrocaCalMonth = base.getMonth();
            renderMenuTrocaMiniCal();
          }
          return;
        }
        const container = document.getElementById('menuSwapStartMiniCalContainer');
        const endContainer = document.getElementById('menuSwapEndMiniCalContainer');
        const startInp = document.getElementById('swapStartDate');
        if (!container) return;
        if (endContainer) {
          endContainer.classList.add('hidden');
          endContainer.dataset.certasMode = '';
        }
        if (container.dataset.certasMode === '1') {
          container.classList.toggle('hidden');
        } else {
          container.dataset.certasMode = '1';
          container.classList.remove('hidden');
        }
        if (!container.classList.contains('hidden')) {
          const ref = parseDateISO((startInp && startInp.value) || appState.focusedDate || formatDateISO(new Date()));
          certasCalYear = ref.getFullYear();
          certasCalMonth = ref.getMonth();
          renderCertasStartMiniCalendar();
        }
      });

      document.getElementById('btnToggleMenuDestrocaMiniCal')?.addEventListener('click', () => {
        if (!isCertasPanelActive()) {
          const startBox = document.getElementById('menuSwapStartMiniCalContainer');
          const endBox = document.getElementById('menuSwapEndMiniCalContainer');
          if (!endBox) return;
          if (startBox) startBox.classList.add('hidden');
          endBox.classList.toggle('hidden');
          if (!endBox.classList.contains('hidden')) {
            const curEnd = document.getElementById('swapEndDate')?.value;
            const curStart = document.getElementById('swapStartDate')?.value;
            const base = curEnd ? parseDateISO(curEnd) : (curStart ? parseDateISO(curStart) : new Date());
            menuDestrocaCalYear = base.getFullYear();
            menuDestrocaCalMonth = base.getMonth();
            renderMenuDestrocaMiniCal();
          }
          return;
        }
        const startContainer = document.getElementById('menuSwapStartMiniCalContainer');
        const endContainer = document.getElementById('menuSwapEndMiniCalContainer');
        const startInp = document.getElementById('swapStartDate');
        const endInp = document.getElementById('swapEndDate');
        if (!endContainer) return;
        if (!startInp || !startInp.value) {
          showToast('Selecione primeiro a Data Inicial (dia verde).');
          return;
        }
        if (startContainer) {
          startContainer.classList.add('hidden');
          startContainer.dataset.certasMode = '';
        }
        if (endContainer.dataset.certasMode === '1') {
          endContainer.classList.toggle('hidden');
        } else {
          endContainer.dataset.certasMode = '1';
          endContainer.classList.remove('hidden');
        }
        if (!endContainer.classList.contains('hidden')) {
          const baseISO = (endInp && endInp.value && endInp.value > startInp.value)
            ? endInp.value
            : addDaysISO(startInp.value, 1);
          const ref = parseDateISO(baseISO);
          certasEndCalYear = ref.getFullYear();
          certasEndCalMonth = ref.getMonth();
          renderCertasEndMiniCalendar();
        }
      });

      document.getElementById('swapStartDate')?.addEventListener('change', (e) => {
        if (!isCertasPanelActive()) {
          if (activeSwapCategory === 'normal') {
            refreshNormalSwapSelectors();
            renderMenuTrocaMiniCal();
            renderMenuDestrocaMiniCal();
          } else {
            refreshCertasElementSelectors();
          }
          updateSwapButtonsDisabledState();
          return;
        }
        if (e.target.value) {
          const pickedISO = e.target.value;
          const d = parseDateISO(pickedISO);
          certasCalYear = d.getFullYear();
          certasCalMonth = d.getMonth();
          if (isCertasPanelActive()) {
            if (typeof refreshCertasElementSelectors === 'function') {
              refreshCertasElementSelectors();
            }
            moveEndDateMonthToStartMonth(pickedISO);
            const prefEl = getPreferredElementForCertas();
            const endInp = document.getElementById('swapEndDate');
            const endCheck = (endInp && endInp.value && endInp.value > pickedISO) ? endInp.value : pickedISO;
            const check = prefEl ? checkCertasEligibilityForPreferredOnDate(Number(prefEl.id), pickedISO, endCheck) : null;
            setTimeout(() => {
              if (check && check.ok) autoAssignTrioToCertasSelectors(prefEl, check);
            }, 0);
          }
        } else if (isCertasPanelActive() && typeof refreshCertasElementSelectors === 'function') {
          refreshCertasElementSelectors();
        }
        renderCertasStartMiniCalendar();
        renderCertasEndMiniCalendar();
      });

      document.getElementById('swapEndDate')?.addEventListener('change', (e) => {
        if (!isCertasPanelActive()) {
          if (activeSwapCategory === 'normal') {
            refreshNormalSwapSelectors();
            renderMenuDestrocaMiniCal();
          }
          updateSwapButtonsDisabledState();
          return;
        }
        if (true) {
          const startInp = document.getElementById('swapStartDate');
          if (startInp && startInp.value && e.target.value) {
            if (e.target.value <= startInp.value) {
              showToast('A Data Final deve ser um dia posterior à Data Inicial.');
              e.target.value = '';
            } else if (!isCertasEndDateEligible(startInp.value, e.target.value)) {
              showToast('A Data Final tem de ser um dia verde elegível no Mini-Calendário.');
              e.target.value = '';
            }
          }
          renderCertasStartMiniCalendar();
          renderCertasEndMiniCalendar();
          updateSwapButtonsDisabledState();
        }
      });

      ['btnSubType12', 'btnSubType24'].forEach((id) => {
        document.getElementById(id)?.addEventListener('click', () => {
          setTimeout(() => {
            const startInp = document.getElementById('swapStartDate');
            const endInp = document.getElementById('swapEndDate');
            if (startInp && startInp.value && endInp && endInp.value && !isCertasEndDateEligible(startInp.value, endInp.value)) {
              endInp.value = '';
              updateSwapButtonsDisabledState();
            }
            renderCertasStartMiniCalendar();
            renderCertasEndMiniCalendar();
          }, 0);
        });
      });

      document.getElementById('swap24Elevador')?.addEventListener('change', () => {
        setTimeout(() => {
          const startInp = document.getElementById('swapStartDate');
          const endInp = document.getElementById('swapEndDate');
          if (startInp && startInp.value && endInp && endInp.value && !isCertasEndDateEligible(startInp.value, endInp.value)) {
            endInp.value = '';
            updateSwapButtonsDisabledState();
          }
          renderCertasStartMiniCalendar();
          renderCertasEndMiniCalendar();
        }, 0);
      });

      ['btnCategoryNormal', 'btnCategoryCertas', 'btnSubType12', 'btnSubType24', 'swapElA', 'btnQuickSwaps'].forEach((id) => {
        document.getElementById(id)?.addEventListener('click', () => {
          setTimeout(() => {
            syncCertasMiniCalButtonVisibility();
            if (isCertasPanelActive()) {
              const container = document.getElementById('menuSwapStartMiniCalContainer');
              const startInp = document.getElementById('swapStartDate');
              if (container) {
                container.dataset.certasMode = '1';
                container.classList.remove('hidden');
                const ref = parseDateISO((startInp && startInp.value) || appState.focusedDate || formatDateISO(new Date()));
                certasCalYear = ref.getFullYear();
                certasCalMonth = ref.getMonth();
              }
            }
            renderCertasStartMiniCalendar();
          }, 0);
        });
      });

      ['swapElA', 'swapElB', 'swapElC'].forEach((selId) => {
        document.getElementById(selId)?.addEventListener('change', () => {
          syncCertasMiniCalButtonVisibility();
          renderCertasStartMiniCalendar();
          renderCertasEndMiniCalendar();
        });
      });
    })();
