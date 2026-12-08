/* Turnos EP — v8_16_27 */
/* ==================== MODAIS, FORMULÁRIOS, BACKUPS, EXTENSÕES E EVENTOS ==================== */
    let confirmCallback = null;
    let activeSwapCategory = 'normal'; // 'normal' | 'certas'
    let activeCertasSubType = '1_2'; // '1_2' | '2_4'
    let scheduleFilterMode = 'individual'; // 'individual' | 'all'
    let scheduleFilterElementId = null;
    let swapsFilterMode = 'individual'; // 'individual' | 'all'
    let swapsFilterElementId = null;
    /* ==================== MODAL CLIQUE PROLONGADO (ALTERAR / ADICIONAR TURNO) ==================== */

    function openQuickShiftEditModal(dateISO) {
      if (isGuest()) {
        showToast('Modo de leitura: convidados não podem alterar turnos.');
        return;
      }
      if (!isAdmin() && !userHasOwnSchedule(getCurrentUserId())) {
        showToast('Lance primeiro a sua escala no menu Escala para poder alterar turnos no calendário.');
        return;
      }
      if (appState.elements.length === 0) {
        showToast('Registe primeiro elementos no menu Elementos.');
        openElementsModal();
        return;
      }

      const dObj = parseDateISO(dateISO);
      const wdName = WEEKDAY_SHORT[(dObj.getDay() + 6) % 7];
      const holidayName = getHolidayName(dateISO);
      document.getElementById('quickEditTitle').textContent = `${wdName}, ${formatDatePT(dateISO)}${holidayName ? ` • 🎉 ${holidayName}` : ''}`;
      document.getElementById('quickEditSubtitle').textContent = 'Alterar turnos do dia ou registar Troca Normal';

      const body = document.getElementById('quickEditBody');
      const defaultPreferredId = (!isAdmin() && getCurrentUserId())
        ? getCurrentUserId()
        : Number(appState.preferredElementId || appState.selectedElement || appState.elements[0].id);

      const renderForm = (elId) => {
        const currentItems = getDayItemsForElement(elId, dateISO);
        const manualKey = `${dateISO}|${elId}`;
        const hasManual = Boolean(appState.manualOverrides && appState.manualOverrides[manualKey]);

        const elOptions = getAllOrderedElements().map((el) =>
          `<option value="${el.id}" ${Number(el.id) === Number(elId) ? 'selected' : ''}>${formatElementShortLabel(el)}</option>`
        ).join('');

        const allKeys = getAllShiftKeys();
        const toggleShiftButtons = allKeys.map((code) => {
          const cfg = getShiftConfig(code);
          const isPresent = currentItems.some((it) => it.code === code);
          const activeRing = isPresent
            ? 'ring-2 ring-amber-400 border-amber-300 scale-[1.02]'
            : 'border-white/10 opacity-85 hover:opacity-100';
          return `
            <button type="button" data-code="${code}"
              class="btn-toggle-shift relative py-2.5 px-2 rounded-xl font-extrabold text-xs sm:text-sm shadow active:scale-95 transition border ${activeRing}"
              style="background-color:${cfg.bg};color:${cfg.text};">
              ${isPresent ? '<span class="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow">✓</span>' : ''}
              ${cfg.code}
            </button>
          `;
        }).join('');

        const t0Minus1Active = getUserT1Minus1();
        const nextDayISO = addDaysISO(dateISO, 1);
        const hasShiftedT0FromNextDay = Boolean(
          t0Minus1Active &&
          currentItems.some((it) => String(it.code || '').toUpperCase() === 'T0' && it.isShiftedT1)
        );
        const canShowOwnNormalSwap = isDayEligibleForQuickNormalSwap(elId, dateISO);
        const canShowShiftedT0Swap = hasShiftedT0FromNextDay && isDayEligibleForQuickNormalSwap(elId, nextDayISO);
        const canShowNormalSwap = canShowOwnNormalSwap || canShowShiftedT0Swap;

        const ownWorkShifts = canShowOwnNormalSwap
          ? getWorkShiftsForElementOnDate(elId, dateISO).filter((w) => !(t0Minus1Active && String(w.code || '').toUpperCase() === 'T0'))
          : [];
        const shiftedT0Shifts = canShowShiftedT0Swap
          ? getWorkShiftsForElementOnDate(elId, nextDayISO).filter((w) => String(w.code || '').toUpperCase() === 'T0')
          : [];

        const reqShiftOpts = [];
        if (shiftedT0Shifts.length > 0) {
          const cfgT0 = getShiftConfig('T0');
          reqShiftOpts.push({
            value: `T0@${nextDayISO}`,
            realDateISO: nextDayISO,
            shiftCode: 'T0',
            label: `${cfgT0.code}${cfgT0.hours ? ` — ${cfgT0.hours}` : ''} (ref. ${formatDatePT(nextDayISO)} • T0-1)`
          });
        }
        if (ownWorkShifts.length > 0) {
          buildRequesterShiftOptionsList(ownWorkShifts).forEach((opt) => {
            reqShiftOpts.push({
              value: `${opt.value}@${dateISO}`,
              realDateISO: dateISO,
              shiftCode: opt.value,
              label: opt.label
            });
          });
        }

        const defaultRealSwapDate = reqShiftOpts.length > 0 ? reqShiftOpts[0].realDateISO : dateISO;
        const alreadyHasPendingToday = (canShowOwnNormalSwap && hasPendingSwapRequestOnDate(elId, dateISO)) ||
          (canShowShiftedT0Swap && hasPendingSwapRequestOnDate(elId, nextDayISO));

        const reqShiftOptionsHtml = reqShiftOpts.map((opt, idx) =>
          `<option value="${opt.value}" data-real-date="${opt.realDateISO}" data-shift-code="${opt.shiftCode}" ${idx === 0 ? 'selected' : ''}>${opt.label}</option>`
        ).join('');

        const requesterElOptions = getAllOrderedElements().map((el) =>
          `<option value="${el.id}" ${Number(el.id) === Number(elId) ? 'selected' : ''}>${formatElementShortLabel(el)}</option>`
        ).join('');

        const normalSwapSectionHtml = canShowNormalSwap ? `
          <div class="space-y-2.5 bg-slate-800/80 border border-amber-500/40 rounded-2xl p-3">
            <div class="flex items-center justify-between">
              <label class="block text-[11px] font-bold text-amber-300 uppercase tracking-wider">2. Trocas Normais</label>
              <span class="text-[10px] text-slate-400">Troca &amp; Destroca</span>
            </div>

            ${alreadyHasPendingToday ? `
              <div class="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/40 rounded-xl px-3 py-2.5">
                ⏳ Já existe um pedido de troca pendente para este dia a aguardar aceitação. Não pode voltar a pedir troca para o mesmo dia enquanto estiver pendente.
              </div>
            ` : `
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label for="qeSwapDateTroca" class="block text-[11px] font-semibold text-slate-300 mb-1">Data de Troca <span class="text-slate-400 font-normal">(data real)</span></label>
                  <input id="qeSwapDateTroca" type="date" value="${defaultRealSwapDate}" readonly
                    class="w-full bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold cursor-not-allowed" />
                </div>
                <div>
                  <label for="qeSwapDateDestroca" class="block text-[11px] font-semibold text-slate-300 mb-1">Data de Destroca <span class="text-slate-400 font-normal">(opcional)</span></label>
                  <input id="qeSwapDateDestroca" type="date"
                    class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400" />
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label for="qeSwapEl1" class="block text-[11px] font-semibold text-slate-300 mb-1">Elemento que pede a Troca</label>
                  <select id="qeSwapEl1" ${!isAdmin() ? 'disabled' : ''}
                    class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-semibold disabled:opacity-75">
                    ${requesterElOptions}
                  </select>
                </div>
                <div>
                  <label for="qeSwapShift1" class="block text-[11px] font-semibold text-slate-300 mb-1">Turno do Elemento que pede a Troca</label>
                  <select id="qeSwapShift1"
                    class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-semibold">
                    ${reqShiftOptionsHtml}
                  </select>
                </div>
              </div>

              <!-- Quando Data de Destroca está preenchida -->
              <div id="qeWithDestrocaWrap" class="hidden space-y-2">
                <div>
                  <label for="qeSwapEl2" class="block text-[11px] font-semibold text-slate-300 mb-1">Elemento que faz o Turno</label>
                  <select id="qeSwapEl2"
                    class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-semibold">
                    <option value="">-- Selecione o Elemento que faz o Turno --</option>
                  </select>
                </div>

                <div>
                  <label for="qeSwapShift2" class="block text-[11px] font-semibold text-slate-300 mb-1">Turno que o elemento faz no dia da destroca</label>
                  <select id="qeSwapShift2"
                    class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-semibold">
                    <option value="">-- Selecione a Data de Destroca e o Elemento --</option>
                  </select>
                </div>
              </div>

              <!-- Quando Data de Destroca NÃO está preenchida: Enviar notificação a todos os elegíveis ou a 1/vários com visto -->
              <div id="qeBroadcastWrap" class="space-y-2 bg-slate-900/80 border border-sky-500/40 rounded-2xl p-2.5">
                <div class="flex items-center justify-between gap-2">
                  <label class="text-[11px] font-bold text-sky-300 uppercase tracking-wider">Elemento(s) que podem fazer o Turno</label>
                  <button id="btnQeSelectAllTargets" type="button" class="px-2 py-1 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/40 text-sky-200 font-bold text-[10px] transition">
                    ✓ Selecionar Todos
                  </button>
                </div>
                <input id="qeTargetSearchInput" type="text" placeholder="🔎 Procurar elemento elegível..."
                  class="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400" />
                <div id="qeTargetChecklist" class="max-h-40 overflow-y-auto space-y-1 pr-1"></div>
              </div>

              <button id="btnQeApplyNormalSwap" type="button" disabled
                class="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-xs transition shadow">
                Enviar Pedido de Troca
              </button>
            `}
          </div>
        ` : '';

        body.innerHTML = `
          <div>
            <label class="block text-[11px] font-semibold text-slate-300 mb-1">Elemento</label>
            <select id="quickEditElSelect" ${!isAdmin() ? 'disabled' : ''} class="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold disabled:opacity-70">
              ${elOptions}
            </select>
          </div>

          <div class="bg-slate-800/70 border border-slate-700 rounded-2xl p-3 flex items-center justify-between gap-2">
            <span class="text-xs text-slate-300 font-semibold shrink-0">Turno(s) atual(is):</span>
            <div class="flex items-center gap-1.5 flex-wrap justify-end">
              ${currentItems.length === 0 ? '<span class="text-xs text-slate-500">Sem escala</span>' : currentItems.map((it) => createShiftBadgeHTML(it, 'normal')).join('')}
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="block text-[11px] font-bold text-sky-300 uppercase tracking-wider">1. Alterar Turnos (Ativar / Retirar)</label>
              <span class="text-[10px] text-slate-400">✓ = turno atual</span>
            </div>
            <div class="grid grid-cols-6 gap-1.5">
              ${toggleShiftButtons}
            </div>
            <p class="text-[11px] text-slate-400">Clicar no mesmo turno (<span class="text-amber-300 font-bold">✓</span>) retira-o; clicar noutro turno acrescenta-o.</p>
          </div>

          ${normalSwapSectionHtml}

          ${hasManual ? `
            <button id="btnResetManualDay" type="button" class="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-600">
              Repor Turno Original da Escala / Trocas
            </button>
          ` : ''}
        `;

        document.getElementById('quickEditElSelect').addEventListener('change', (e) => {
          renderForm(Number(e.target.value));
        });

        body.querySelectorAll('.btn-toggle-shift').forEach((btn) => {
          btn.addEventListener('click', () => {
            const code = btn.dataset.code;
            const existing = getDayItemsForElement(elId, dateISO).map((it) => ({
              code: it.code,
              swapped: Boolean(it.swapped),
              swapFolga: Boolean(it.swapFolga),
              note: it.note || '',
              isManual: true
            }));
            const alreadyExists = existing.some((it) => it.code === code);

            let updatedList;
            if (alreadyExists) {
              updatedList = existing.filter((it) => it.code !== code);
              showToast(`Turno ${getShiftConfig(code).code} retirado do dia ${formatDatePT(dateISO)}.`);
            } else {
              const isOffOrAbsence = code === 'F' || isAbsenceScheduleCode(code);
              if (isOffOrAbsence) {
                updatedList = [
                  {
                    code,
                    swapped: false,
                    note: 'Alteração manual no dia',
                    isManual: true
                  }
                ];
              } else {
                const baseList = existing.filter(
                  (it) => it.code !== 'F' && !isAbsenceScheduleCode(it.code)
                );
                updatedList = [
                  ...baseList,
                  {
                    code,
                    swapped: baseList.length > 0,
                    note: 'Alteração manual no dia',
                    isManual: true
                  }
                ];
              }

              const workCandidateCodes = updatedList
                .map((it) => String(it.code || '').trim().toUpperCase())
                .filter((c) => WORK_SHIFT_CODES.includes(c));

              if (!isOffOrAbsence && wouldCauseThreeConsecutiveShifts(elId, dateISO, workCandidateCodes)) {
                showToast('Não é permitido fazer 3 turnos seguidos nem combinação incompatível.');
                return;
              }

              if (!isManualAvulsoCompatibleWithCertas(elId, dateISO, updatedList)) {
                showToast(`Turno ${getShiftConfig(code).code} incompatível com as Trocas Certas neste dia (não pode interferir na rotação).`);
                return;
              }

              showToast(`Turno ${getShiftConfig(code).code} acrescentado no dia ${formatDatePT(dateISO)}.`);
            }

            const prevSnap = snapshotCalendarDiffState(appState);
            appState.manualOverrides[manualKey] = updatedList;
            saveState();
            applyCalendarUpdateAfterDiff(prevSnap);
            renderForm(elId);
          });
        });

        if (canShowNormalSwap && !alreadyHasPendingToday) {
          const qeDateTrocaInp = document.getElementById('qeSwapDateTroca');
          const qeDateDestrocaInp = document.getElementById('qeSwapDateDestroca');
          const qeEl1Sel = document.getElementById('qeSwapEl1');
          const qeShift1Sel = document.getElementById('qeSwapShift1');
          const qeWithDestrocaWrap = document.getElementById('qeWithDestrocaWrap');
          const qeBroadcastWrap = document.getElementById('qeBroadcastWrap');
          const qeEl2Sel = document.getElementById('qeSwapEl2');
          const qeShift2Sel = document.getElementById('qeSwapShift2');
          const qeSearchInp = document.getElementById('qeTargetSearchInput');
          const qeChecklist = document.getElementById('qeTargetChecklist');
          const qeSelectAllBtn = document.getElementById('btnQeSelectAllTargets');
          const qeApplyBtn = document.getElementById('btnQeApplyNormalSwap');

          let qeSelectedTargetIds = new Set();

          const parseQeShift1Selection = () => {
            const raw = String(qeShift1Sel.value || '');
            if (raw.includes('@')) {
              const [sc, rd] = raw.split('@');
              return { shiftCode: sc, realDateISO: rd || qeDateTrocaInp.value };
            }
            return { shiftCode: raw, realDateISO: qeDateTrocaInp.value };
          };

          const getQeEligibleBroadcastList = () => {
            const parsedS1 = parseQeShift1Selection();
            const list = getEligibleNormalSwapCoveringElements(
              Number(qeEl1Sel.value),
              parsedS1.shiftCode,
              parsedS1.realDateISO,
              ''
            );
            list.forEach((el) => { el._previewDateISO = qeDateTrocaInp.value; });
            return list;
          };

          const updateQeButtonState = () => {
            const hasDestroca = Boolean(qeDateDestrocaInp.value);
            if (hasDestroca) {
              qeApplyBtn.textContent = 'Aplicar Troca Normal';
              qeApplyBtn.disabled = !(
                qeDateTrocaInp.value &&
                qeDateDestrocaInp.value &&
                qeEl1Sel.value &&
                qeShift1Sel.value &&
                qeEl2Sel.value &&
                qeShift2Sel.value &&
                qeEl1Sel.value !== qeEl2Sel.value
              );
            } else {
              const count = qeSelectedTargetIds.size;
              qeApplyBtn.textContent = count > 0
                ? `Enviar Notificação de Troca (${count} selecionado${count > 1 ? 's' : ''})`
                : 'Selecione pelo menos 1 Elemento';
              qeApplyBtn.disabled = !(
                qeDateTrocaInp.value &&
                qeEl1Sel.value &&
                qeShift1Sel.value &&
                count > 0
              );
            }
          };

          const refreshQeBroadcastChecklist = () => {
            const eligible = getQeEligibleBroadcastList();
            const validIds = new Set(eligible.map((e) => Number(e.id)));
            qeSelectedTargetIds = new Set(Array.from(qeSelectedTargetIds).filter((id) => validIds.has(id)));
            qeChecklist.innerHTML = renderEligibleTargetChecklistHTML(eligible, qeSelectedTargetIds, qeSearchInp.value);

            const allSelected = eligible.length > 0 && eligible.every((e) => qeSelectedTargetIds.has(Number(e.id)));
            qeSelectAllBtn.textContent = allSelected ? '✕ Desmarcar Todos' : `✓ Selecionar Todos (${eligible.length})`;

            qeChecklist.querySelectorAll('.target-el-checkbox').forEach((chk) => {
              chk.addEventListener('change', () => {
                const idNum = Number(chk.value);
                if (chk.checked) qeSelectedTargetIds.add(idNum);
                else qeSelectedTargetIds.delete(idNum);
                refreshQeBroadcastChecklist();
                updateQeButtonState();
              });
            });
            updateQeButtonState();
          };

          const updateQeShift2Options = (preferredVal = '') => {
            const parsedS1 = parseQeShift1Selection();
            const dTroca = parsedS1.realDateISO;
            if (qeDateTrocaInp.value !== dTroca) qeDateTrocaInp.value = dTroca;
            const dDestroca = qeDateDestrocaInp.value;
            const reqId = Number(qeEl1Sel.value);
            const covId = Number(qeEl2Sel.value);

            if (!dDestroca) {
              qeShift2Sel.innerHTML = `<option value="">-- Selecione primeiro a Data de Destroca --</option>`;
              updateQeButtonState();
              return;
            }

            const reqShiftCode = parsedS1.shiftCode;
            if (!covId) {
              const eligibleCovIds = Array.from(qeEl2Sel.options)
                .map((o) => Number(o.value))
                .filter((id) => id > 0);
              const allDestrocaOpts = [];
              eligibleCovIds.forEach((cid) => {
                const cEl = getElementById(cid);
                const cLabel = cEl ? formatElementShortLabel(cEl) : '';
                const shifts = getEligibleDestrocaShiftsForSwap(reqId, cid, dTroca, dDestroca, reqShiftCode);
                shifts.forEach((it) => {
                  const isDouble = Boolean(it.isDouble || String(it.code || '').includes('+'));
                  const shiftDesc = isDouble
                    ? `🔄 Os 2 Turnos (${formatShiftCodeAndHoursForUser(it.code)})`
                    : `${getShiftConfig(it.code).code}${getShiftConfig(it.code).hours ? ` (${getShiftConfig(it.code).hours})` : ''}`;
                  const isSameDay = dTroca === dDestroca;
                  allDestrocaOpts.push({
                    elId: cid,
                    value: `${it.code}|${isSameDay ? 'TROCA' : 'DESTROCA'}`,
                    label: `${cLabel} — ${shiftDesc}`
                  });
                });
              });

              if (allDestrocaOpts.length === 0) {
                qeShift2Sel.innerHTML = `<option value="">Sem turnos compatíveis na Data de Destroca</option>`;
              } else {
                qeShift2Sel.innerHTML = `<option value="">-- Selecione o Turno / Elemento na Destroca --</option>` +
                  allDestrocaOpts.map((opt) =>
                    `<option value="${opt.value}" data-el2="${opt.elId}">${opt.label}</option>`
                  ).join('');
              }
              updateQeButtonState();
              return;
            }

            const validShifts = getEligibleDestrocaShiftsForSwap(reqId, covId, dTroca, dDestroca, reqShiftCode);
            if (validShifts.length === 0) {
              qeShift2Sel.innerHTML = `<option value="">Sem turno compatível nesta Data de Destroca</option>`;
              updateQeButtonState();
              return;
            }

            const isSameDay = dTroca === dDestroca;
            const covEl = getElementById(covId);
            const covName = covEl ? getFirstAndLastName(covEl.name) : '';
            const opts = validShifts.map((it) => {
              const isDouble = Boolean(it.isDouble || String(it.code || '').includes('+'));
              const shiftDesc = isDouble
                ? `🔄 Os 2 Turnos (${formatShiftCodeAndHoursForUser(it.code)})`
                : `${getShiftConfig(it.code).code}${getShiftConfig(it.code).hours ? ` (${getShiftConfig(it.code).hours})` : ''}`;
              return {
                value: `${it.code}|${isSameDay ? 'TROCA' : 'DESTROCA'}`,
                label: `${shiftDesc} (${covName})`
              };
            });

            qeShift2Sel.innerHTML = (opts.length > 1 ? `<option value="">-- Selecione o Turno na Destroca --</option>` : '') +
              opts.map((o) => `<option value="${o.value}">${o.label}</option>`).join('');

            if (preferredVal && opts.some((o) => o.value === preferredVal)) {
              qeShift2Sel.value = preferredVal;
            } else if (opts.length === 1) {
              qeShift2Sel.value = opts[0].value;
            } else {
              qeShift2Sel.value = '';
            }
            updateQeButtonState();
          };

          const updateQeEl2Options = () => {
            const parsedS1 = parseQeShift1Selection();
            const dTroca = parsedS1.realDateISO;
            if (qeDateTrocaInp.value !== dTroca) qeDateTrocaInp.value = dTroca;
            const dDestroca = qeDateDestrocaInp.value;
            const reqId = Number(qeEl1Sel.value);
            const reqShift = parsedS1.shiftCode;

            if (!dDestroca) {
              qeWithDestrocaWrap.classList.add('hidden');
              qeBroadcastWrap.classList.remove('hidden');
              refreshQeBroadcastChecklist();
              return;
            }

            qeWithDestrocaWrap.classList.remove('hidden');
            qeBroadcastWrap.classList.add('hidden');

            const prevEl2 = qeEl2Sel.value;
            const prevShift2 = qeShift2Sel.value;

            const eligibleEls = getEligibleNormalSwapCoveringElements(reqId, reqShift, dTroca, dDestroca);
            if (eligibleEls.length === 0) {
              qeEl2Sel.innerHTML = `<option value="">Sem elementos elegíveis pelos critérios</option>`;
              qeEl2Sel.value = '';
            } else {
              qeEl2Sel.innerHTML = `<option value="">-- Selecione o Elemento que faz o Turno (${eligibleEls.length}) --</option>` +
                eligibleEls.map((el) => {
                  const st = getElementDayStatusForNormalSwap(el.id, dTroca);
                  const statusTag = st.isFolga
                    ? 'Folga'
                    : st.workShifts.map((w) => getShiftConfig(w.code).code).join('+');
                  return `<option value="${el.id}">${formatElementShortLabel(el)} (${statusTag})</option>`;
                }).join('');
              qeEl2Sel.value = eligibleEls.some((el) => String(el.id) === prevEl2) ? prevEl2 : '';
            }
            updateQeShift2Options(prevShift2);
          };

          qeEl1Sel.addEventListener('change', () => {
            const newReqId = Number(qeEl1Sel.value);
            if (hasPendingSwapRequestOnDate(newReqId, dateISO) || (t0Minus1Active && hasPendingSwapRequestOnDate(newReqId, nextDayISO))) {
              renderForm(newReqId);
              return;
            }
            const newOwnShifts = isDayEligibleForQuickNormalSwap(newReqId, dateISO)
              ? getWorkShiftsForElementOnDate(newReqId, dateISO).filter((w) => !(t0Minus1Active && String(w.code || '').toUpperCase() === 'T0'))
              : [];
            const newNextShifts = t0Minus1Active
              ? getWorkShiftsForElementOnDate(newReqId, nextDayISO).filter((w) => String(w.code || '').toUpperCase() === 'T0')
              : [];
            const combinedOpts = [];
            if (newNextShifts.length > 0) {
              const cfgT0 = getShiftConfig('T0');
              combinedOpts.push({
                value: `T0@${nextDayISO}`,
                realDateISO: nextDayISO,
                shiftCode: 'T0',
                label: `${cfgT0.code}${cfgT0.hours ? ` — ${cfgT0.hours}` : ''} (ref. ${formatDatePT(nextDayISO)} • T0-1)`
              });
            }
            if (newOwnShifts.length > 0) {
              buildRequesterShiftOptionsList(newOwnShifts).forEach((opt) => {
                combinedOpts.push({
                  value: `${opt.value}@${dateISO}`,
                  realDateISO: dateISO,
                  shiftCode: opt.value,
                  label: opt.label
                });
              });
            }
            qeShift1Sel.innerHTML = combinedOpts.map((opt, idx) =>
              `<option value="${opt.value}" data-real-date="${opt.realDateISO}" data-shift-code="${opt.shiftCode}" ${idx === 0 ? 'selected' : ''}>${opt.label}</option>`
            ).join('');
            if (combinedOpts.length > 0) {
              qeDateTrocaInp.value = combinedOpts[0].realDateISO;
            }
            qeSelectedTargetIds = new Set();
            updateQeEl2Options();
          });

          qeShift1Sel.addEventListener('change', () => {
            qeSelectedTargetIds = new Set();
            updateQeEl2Options();
          });
          qeDateDestrocaInp.addEventListener('change', updateQeEl2Options);
          qeSearchInp.addEventListener('input', refreshQeBroadcastChecklist);
          qeSelectAllBtn.addEventListener('click', () => {
            const eligible = getQeEligibleBroadcastList();
            const allSelected = eligible.length > 0 && eligible.every((e) => qeSelectedTargetIds.has(Number(e.id)));
            if (allSelected) {
              qeSelectedTargetIds.clear();
            } else {
              eligible.forEach((e) => qeSelectedTargetIds.add(Number(e.id)));
            }
            refreshQeBroadcastChecklist();
          });
          qeEl2Sel.addEventListener('change', () => updateQeShift2Options(''));
          qeShift2Sel.addEventListener('change', () => {
            const selectedOpt = qeShift2Sel.options[qeShift2Sel.selectedIndex];
            if (selectedOpt && selectedOpt.dataset && selectedOpt.dataset.el2 && !qeEl2Sel.value) {
              qeEl2Sel.value = selectedOpt.dataset.el2;
              updateQeShift2Options(qeShift2Sel.value);
              return;
            }
            updateQeButtonState();
          });

          qeApplyBtn.addEventListener('click', () => {
            const parsedS1 = parseQeShift1Selection();
            const startDate = parsedS1.realDateISO;
            const endDate = qeDateDestrocaInp.value;
            const el1 = Number(qeEl1Sel.value);
            const shiftCode1 = parsedS1.shiftCode;

            if (hasPendingSwapRequestOnDate(el1, startDate)) {
              showToast('Já existe um pedido de troca pendente para este dia.');
              return;
            }

            if (!endDate) {
              const targetIds = Array.from(qeSelectedTargetIds).filter((tid) =>
                canElementCoverShiftOnDate(tid, shiftCode1, startDate)
              );
              if (!startDate || !el1 || !shiftCode1 || targetIds.length === 0) {
                showToast('Selecione pelo menos 1 elemento elegível para enviar notificação.');
                return;
              }
              const {
                approvals,
                status: bStatus,
                notifiedIds
              } = buildSwapApprovalsAndStatus([el1, ...targetIds], getCurrentUserId() || el1);
              const singleNoEmailApproved = targetIds.length === 1 && bStatus === 'approved';

              const createdRule = {
                id: Date.now() + Math.floor(Math.random() * 1000),
                category: 'normal',
                isBroadcast: !singleNoEmailApproved,
                startDate,
                endDate: '',
                el1,
                el2: targetIds.length === 1 ? targetIds[0] : null,
                targetIds,
                originalTargetIds: [...targetIds],
                shiftCode1,
                shiftCode2: '',
                shiftCode: shiftCode1,
                status: singleNoEmailApproved ? 'approved' : 'pending',
                requestedBy: getCurrentUserId() || el1,
                approvals,
                noEmailAutoApproved: notifiedIds.length === 0
              };
              appState.swapRules.push(createdRule);

              saveState();
              updateNotificationsBadge(false);
              renderActiveView();
              closeQuickShiftEditModal();
              showToast(singleNoEmailApproved
                ? 'Troca Normal autorizada automaticamente (elemento sem email registado)!'
                : `Notificação de troca enviada para ${notifiedIds.length} elemento(s) elegível(eis)!`);
              if (typeof dispatchImmediateSwapEmailNotification === 'function') {
                dispatchImmediateSwapEmailNotification(createdRule);
              }
              return;
            }

            const el2 = Number(qeEl2Sel.value);
            const shiftCode2 = qeShift2Sel.value;

            if (!startDate || !endDate || !el1 || !shiftCode1 || !el2 || !shiftCode2 || el1 === el2) {
              showToast('Preencha todos os campos da Troca Normal.');
              return;
            }

            if (!canElementCoverShiftOnDate(el2, shiftCode1, startDate)) {
              showToast('O Elemento selecionado não cumpre os critérios de troca na Data de Troca.');
              return;
            }

            const [turnoEl2Clean] = String(shiftCode2).split('|');
            if (startDate !== endDate && !canElementCoverShiftOnDate(el1, turnoEl2Clean, endDate)) {
              showToast('O Elemento que pede a troca não cumpre os critérios na Data de Destroca.');
              return;
            }

            const {
              approvals: normApprovals,
              status: normStatus,
              notifiedIds: normNotifiedIds
            } = buildSwapApprovalsAndStatus([el1, el2], getCurrentUserId() || el1);

            const createdRule = {
              id: Date.now() + Math.floor(Math.random() * 1000),
              category: 'normal',
              startDate,
              endDate,
              el1,
              el2,
              shiftCode1,
              shiftCode2,
              shiftCode: shiftCode1,
              status: normStatus,
              requestedBy: getCurrentUserId() || el1,
              approvals: normApprovals,
              noEmailAutoApproved: normNotifiedIds.length === 0
            };
            appState.swapRules.push(createdRule);

            saveState();
            updateNotificationsBadge(false);
            renderActiveView();
            closeQuickShiftEditModal();
            showToast(normStatus === 'pending'
              ? 'Pedido de Troca Normal enviado! Aguarda confirmação do outro elemento (ative "+ Pend." para ver no calendário).'
              : (!elementHasEmail(el2) && !isAdmin()
                ? 'Troca Normal autorizada automaticamente (elemento sem email registado)!'
                : 'Troca Normal aplicada no calendário!'));
            if (typeof dispatchImmediateSwapEmailNotification === 'function') {
              dispatchImmediateSwapEmailNotification(createdRule);
            }
          });

          updateQeEl2Options();
        }

        const resetBtn = document.getElementById('btnResetManualDay');
        if (resetBtn) {
          resetBtn.addEventListener('click', () => {
            const prevSnap = snapshotCalendarDiffState(appState);
            delete appState.manualOverrides[manualKey];
            saveState();
            applyCalendarUpdateAfterDiff(prevSnap);
            renderForm(elId);
            showToast('Turno original reposto.');
          });
        }
      };

      renderForm(defaultPreferredId);
      document.getElementById('quickShiftEditModal').classList.remove('hidden');
    }

    function closeQuickShiftEditModal() {
      document.getElementById('quickShiftEditModal').classList.add('hidden');
    }

    /* ==================== MODAL DETALHE DO DIA ==================== */

    function buildElementNotesHTML(dateISO, el, items, modePrefix = 'modal') {
      const firstName = getFirstAndLastName(el.name);
      if (items.length > 1) {
        const legacyNote = getNote(dateISO, el.id, '');
        return items.map((it, idx) => {
          const shiftKey = `${it.code}_${idx}`;
          const cfg = getShiftConfig(it.code);
          const existingShiftNote = getShiftNoteOnly(dateISO, el.id, shiftKey) || (idx === 0 ? legacyNote : '');
          return `
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center justify-center font-extrabold rounded-md text-[10px] px-2 py-1 shrink-0 min-w-[38px]"
                style="background-color:${cfg.bg};color:${cfg.text};">${cfg.code}</span>
              <input type="text" data-el="${el.id}" data-shift-key="${shiftKey}" value="${existingShiftNote.replace(/"/g, '&quot;')}"
                placeholder="Nota para ${cfg.code}${cfg.hours ? ` (${cfg.hours})` : ''}..."
                class="${modePrefix}-note-input flex-1 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500" />
              <button type="button" data-el="${el.id}" data-shift-key="${shiftKey}"
                class="btn-${modePrefix}-save-note px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white shrink-0">OK</button>
            </div>
          `;
        }).join('');
      }

      const singleShiftKey = items.length === 1 ? `${items[0].code}_0` : '';
      const userNote = (singleShiftKey ? getShiftNoteOnly(dateISO, el.id, singleShiftKey) : '') || getNote(dateISO, el.id, '');
      const shiftHint = items.length === 1 ? ` (${getShiftConfig(items[0].code).code})` : '';
      return `
        <div class="flex gap-2">
          <input type="text" data-el="${el.id}" data-shift-key="${singleShiftKey}" value="${userNote.replace(/"/g, '&quot;')}"
            placeholder="Nota para ${firstName}${shiftHint}..."
            class="${modePrefix}-note-input flex-1 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500" />
          <button type="button" data-el="${el.id}" data-shift-key="${singleShiftKey}"
            class="btn-${modePrefix}-save-note px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white shrink-0">OK</button>
        </div>
      `;
    }

    function openDayModal(dateISO) {
      appState.focusedDate = dateISO;
      saveState(false, true);

      const modal = document.getElementById('dayModal');
      const dObj = parseDateISO(dateISO);
      const wdName = WEEKDAY_SHORT[(dObj.getDay() + 6) % 7];
      const holidayName = getHolidayName(dateISO);

      document.getElementById('dayModalTitle').textContent = `${wdName}, ${formatDatePT(dateISO)}${holidayName ? ` • ${holidayName}` : ''}`;
      const dayNormalSwaps = !isGuest()
        ? (appState.swapRules || []).filter((r) => r && r.category === 'normal' && isSwapRuleVisibleInCalendar(r) && (r.startDate === dateISO || r.endDate === dateISO))
        : [];
      const dayModalSubEl = document.getElementById('dayModalSubtitle');
      if (dayNormalSwaps.length > 0) {
        dayModalSubEl.innerHTML = `Turnos dos elementos com trocas e notas • <button type="button" id="btnDayModalOpenNormalSwaps" class="text-amber-300 hover:text-amber-200 font-bold underline">Ver Troca Normal no Menu Trocas (${dayNormalSwaps.length})</button>`;
        setTimeout(() => {
          document.getElementById('btnDayModalOpenNormalSwaps')?.addEventListener('click', () => {
            closeDayModal();
            openNormalSwapFromCalendarDay(dateISO, dayNormalSwaps[0].id);
          });
        }, 0);
      } else {
        dayModalSubEl.textContent = 'Turnos dos elementos com trocas e notas';
      }

      const body = document.getElementById('dayModalBody');
      if (appState.elements.length === 0) {
        body.innerHTML = `<p class="text-slate-400 text-center py-6">Nenhum elemento registado. Adicione elementos no menu <strong>Elementos</strong>.</p>`;
      } else {
        const prefId = appState.preferredElementId ? Number(appState.preferredElementId) : null;
        const prefEl = prefId ? getElementById(prefId) : null;

        const myUidModal = getCurrentUserId();
        const baseLoginElId = (appState.preferredElementId ? Number(appState.preferredElementId) : null) || myUidModal || Number(appState.selectedElement);
        let visibleModalElements;
        if (isGuest() && currentUser.preferredElementId) {
          visibleModalElements = appState.elements.filter((el) => Number(el.id) === Number(currentUser.preferredElementId));
        } else if (appState.displayMode === 'el_trocas' && baseLoginElId) {
          visibleModalElements = getSwapPartnersOnDate(baseLoginElId, dateISO);
        } else {
          visibleModalElements = appState.elements.filter((el) =>
            elementHasScheduleOrShifts(el.id) ||
            (myUidModal && Number(el.id) === Number(myUidModal) && hasAnyNoteForElementOnDate(dateISO, el.id))
          );
        }
        const validPrefEl = prefEl && visibleModalElements.some((el) => Number(el.id) === Number(prefEl.id)) ? prefEl : null;

        const otherElements = visibleModalElements
          .filter((el) => !validPrefEl || Number(el.id) !== Number(validPrefEl.id))
          .map((el) => {
            const items = getDayItemsForElement(el.id, dateISO);
            const rank = items.length > 0 ? getBestRankForItems(items, true) : 99;
            return { el, rank: rank === -1 ? 98 : rank };
          })
          .sort((a, b) => {
            if (a.rank !== b.rank) return a.rank - b.rank;
            return compareScaleNumbers(a.el, b.el);
          })
          .map((entry) => entry.el);

        const orderedElements = validPrefEl ? [validPrefEl, ...otherElements] : otherElements;

        let html = orderedElements.length === 0
          ? `<p class="text-slate-400 text-center py-6">Nenhum elemento com escala ou turnos lançados.</p>`
          : '';
        orderedElements.forEach((el) => {
          const isPref = prefId && Number(el.id) === prefId;
          const items = getDayItemsForElement(el.id, dateISO);
          const swapNotes = items.map((i) => i.note).filter(Boolean).join(' • ');
          const isOwnModalEl = myUidModal && Number(el.id) === Number(myUidModal);
          const notesInputsHtml = isOwnModalEl ? buildElementNotesHTML(dateISO, el, items, 'modal') : '';

          const badgesHtml = items.length === 0
            ? '<span class="text-xs text-slate-500">Sem escala</span>'
            : items.map((it) => {
                const cfg = getShiftConfig(it.code);
                const swapClass = it.pending ? 'swap-pending-badge' : (it.swapped ? 'swap-circle-badge' : (it.swapFolga ? 'swap-folga-badge' : ''));
                const ownerSuffix = it.ownerEl ? ` <span class="font-semibold opacity-95">${formatOwnerInParens(it.ownerEl)}</span>` : '';
                return `<span class="inline-flex items-center gap-1 font-extrabold rounded-md text-xs px-2 py-0.5 leading-tight ${swapClass}"
                  style="background-color:${cfg.bg};color:${cfg.text};">${cfg.code}${ownerSuffix}</span>`;
              }).join('');

          html += `
            <div class="bg-slate-800/80 border ${isPref ? 'border-amber-400/70' : 'border-slate-700'} rounded-2xl p-3 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <div class="font-bold text-white flex items-center gap-1.5">
                    <span>${getFirstAndLastName(el.name)}</span>
                    ${isPref ? '<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40">Preferencial</span>' : ''}
                  </div>
                  <div class="text-[11px] text-slate-400">
                    ${el.category ? `${el.category} • ` : ''}Nr.: ${el.scaleNum || '—'}${el.srh ? ` • SRH: ${el.srh}` : ''}
                  </div>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap justify-end">
                  ${badgesHtml}
                </div>
              </div>
              ${swapNotes ? `<div class="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-2.5 py-1">${swapNotes}</div>` : ''}
              <div class="space-y-1.5">
                ${notesInputsHtml}
              </div>
            </div>
          `;
        });
        body.innerHTML = html;

        body.querySelectorAll('.btn-modal-save-note').forEach((btn) => {
          btn.addEventListener('click', () => {
            const elId = btn.dataset.el;
            const shiftKey = btn.dataset.shiftKey || '';
            const inp = body.querySelector(`.modal-note-input[data-el="${elId}"][data-shift-key="${shiftKey}"]`);
            if (inp) {
              setNote(dateISO, elId, inp.value, shiftKey);
              showToast('Nota atualizada.');
            }
          });
        });
      }

      modal.classList.remove('hidden');
    }

    function closeDayModal() {
      document.getElementById('dayModal').classList.add('hidden');
    }

    /* ==================== MENU 1: ELEMENTOS + VERIFICAÇÃO NR ESCALA + BACKUP ==================== */

    function focusElementNameInputAtTop() {
      const scrollBody = document.getElementById('elementsModalScrollBody');
      const nameInput = document.getElementById('elInputName');
      if (scrollBody) scrollBody.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => {
        if (nameInput) {
          nameInput.focus();
          if (typeof nameInput.select === 'function') {
            try { nameInput.select(); } catch (e) {}
          }
        }
      }, 60);
    }

    function getFilteredSortedElements() {
      const baseList = getSortedElements();
      const q = String(document.getElementById('elSearchInput')?.value || '').trim().toLowerCase();
      if (!q) return baseList;
      return baseList.filter((el) => {
        const hay = `${el.name || ''} ${el.scaleNum || ''} ${el.scaleName || ''} ${el.category || ''} ${el.srh || ''} ${el.email || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    function populateAdminQuickPickSelect(selectedId = '') {
      const pickSel = document.getElementById('elQuickPickSelect');
      if (!pickSel) return;
      const list = getFilteredSortedElements();
      pickSel.innerHTML =
        `<option value="">-- Elevador: escolher elemento (${list.length}) --</option>` +
        list.map((el) => `<option value="${el.id}">${formatElementShortLabel(el)}${el.category ? ` (${el.category})` : ''}</option>`).join('');
      if (selectedId && list.some((el) => String(el.id) === String(selectedId))) {
        pickSel.value = String(selectedId);
      } else {
        pickSel.value = '';
      }
    }

    function loadElementIntoAdminForm(el, focusName = true) {
      if (!el || !isAdmin()) return;
      document.getElementById('editElementId').value = String(el.id);
      document.getElementById('elementFormTitle').textContent = `Editar Elemento: ${el.name}`;
      document.getElementById('btnCancelEditElement').classList.remove('hidden');
      document.getElementById('elInputName').value = el.name || '';
      const catSelect = document.getElementById('elInputCategory');
      if (el.category && !Array.from(catSelect.options).some((o) => o.value === el.category)) {
        const opt = document.createElement('option');
        opt.value = el.category;
        opt.textContent = el.category;
        catSelect.appendChild(opt);
      }
      catSelect.value = el.category || 'Guarda';
      document.getElementById('elInputScaleNum').value = el.scaleNum || '';
      document.getElementById('elInputScaleName').value = el.scaleName || '';
      document.getElementById('elInputSRH').value = el.srh || '';
      if (document.getElementById('elInputEmail')) document.getElementById('elInputEmail').value = el.email || '';
      if (document.getElementById('elInputLevel')) document.getElementById('elInputLevel').value = String(el.level || 2);
      if (document.getElementById('elInputPassword')) document.getElementById('elInputPassword').value = el.password || '';

      const pickSel = document.getElementById('elQuickPickSelect');
      if (pickSel) pickSel.value = String(el.id);

      renderElementsManagementList();
      if (focusName) focusElementNameInputAtTop();
    }

    function resetElementForm() {
      document.getElementById('editElementId').value = '';
      document.getElementById('elementFormTitle').textContent = 'Novo Elemento';
      document.getElementById('btnCancelEditElement').classList.add('hidden');
      document.getElementById('elInputName').value = '';
      document.getElementById('elInputCategory').value = 'Guarda';
      document.getElementById('elInputScaleNum').value = '';
      document.getElementById('elInputScaleName').value = '';
      document.getElementById('elInputSRH').value = '';
      if (document.getElementById('elInputEmail')) document.getElementById('elInputEmail').value = '';
      if (document.getElementById('elInputLevel')) document.getElementById('elInputLevel').value = '2';
      if (document.getElementById('elInputPassword')) document.getElementById('elInputPassword').value = '';
      const pickSel = document.getElementById('elQuickPickSelect');
      if (pickSel) pickSel.value = '';
    }

    function getOrderedElementsForManagementAndPdf() {
      const baseList = getFilteredSortedElements();
      if (isAdmin()) return baseList;
      const prefId = (appState.preferredElementId ? Number(appState.preferredElementId) : null) || getCurrentUserId();
      if (!prefId) return baseList;
      const idx = baseList.findIndex((el) => Number(el.id) === Number(prefId));
      if (idx <= 0) return baseList;
      const copy = [...baseList];
      const [prefEl] = copy.splice(idx, 1);
      return [prefEl, ...copy];
    }

    function openElementsModal() {
      if (isGuest()) {
        showToast('Acesso não disponível para convidados.');
        return;
      }
      const admin = isAdmin();
      const searchInp = document.getElementById('elSearchInput');
      if (searchInp) searchInp.value = '';
      resetElementForm();

      const titleEl = document.getElementById('elementsModalTitle');
      const subEl = document.getElementById('elementsModalSubtitle');
      if (titleEl) titleEl.textContent = admin ? 'Menu Elementos' : 'Listagem de Elementos';
      if (subEl) {
        subEl.textContent = admin
          ? 'Pesquise no topo, edite ou adicione elementos'
          : 'Consulte, ordene e exporte a listagem em PDF';
      }

      document.getElementById('adminElementsTopSearchSection')?.classList.toggle('hidden', !admin);
      document.getElementById('adminElementsBackupBar')?.classList.toggle('hidden', !admin);
      document.getElementById('adminElementFormSection')?.classList.toggle('hidden', !admin);

      const sortWrap = document.getElementById('elementsSortSelect')?.parentElement;
      if (sortWrap) sortWrap.classList.remove('hidden');

      const pdfBtn = document.getElementById('btnExportElementsPdf');
      if (pdfBtn) pdfBtn.classList.toggle('hidden', admin);

      const goScheduleBtn = document.getElementById('btnGoToScheduleFromElements');
      if (goScheduleBtn) goScheduleBtn.classList.toggle('hidden', !admin);

      renderElementsManagementList();
      document.getElementById('elementsModal').classList.remove('hidden');
      if (admin) {
        setTimeout(() => document.getElementById('elSearchInput')?.focus(), 50);
      }
    }

    function closeElementsModal() {
      document.getElementById('elementsModal').classList.add('hidden');
    }

    const CATEGORY_RANK_ORDER = [
      'Comissário',
      'Chefe Principal',
      'Chefe',
      'Guarda Principal',
      'Guarda',
      'Guarda Instruendo'
    ];

    function compareScaleNumbers(a, b) {
      const rawA = String(a.scaleNum || '').trim();
      const rawB = String(b.scaleNum || '').trim();
      if (!rawA && !rawB) return 0;
      if (!rawA) return 1;
      if (!rawB) return -1;

      const numA = Number(rawA);
      const numB = Number(rawB);
      if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
        if (numA !== numB) return numA - numB;
      }
      return rawA.localeCompare(rawB, 'pt', { numeric: true, sensitivity: 'base' });
    }

    function elementHasScheduleOrShifts(elementId) {
      const elId = Number(elementId);
      if (appState.schedules.some((s) => Number(s.elementId) === elId)) return true;
      if (appState.swapRules.some((r) => {
        if (r.category === 'normal') return Number(r.el1) === elId || Number(r.el2) === elId;
        if (r.category === 'certas') return Number(r.elA) === elId || Number(r.elB) === elId || Number(r.elC) === elId;
        return false;
      })) return true;
      if (appState.manualOverrides) {
        const suffix = `|${elId}`;
        for (const [k, items] of Object.entries(appState.manualOverrides)) {
          if (k.endsWith(suffix) && Array.isArray(items) && items.length > 0) return true;
        }
      }
      return false;
    }

    function getElementsWithScheduleOrShifts(list) {
      return (list || appState.elements).filter((el) => elementHasScheduleOrShifts(el.id));
    }

    function getAllOrderedElements() {
      const sortedByScale = getSortedElements('scaleNum');
      const prefId = appState.preferredElementId ? Number(appState.preferredElementId) : null;
      if (!prefId) return sortedByScale;
      const prefIdx = sortedByScale.findIndex((el) => Number(el.id) === prefId);
      if (prefIdx <= 0) return sortedByScale;
      const [prefEl] = sortedByScale.splice(prefIdx, 1);
      return [prefEl, ...sortedByScale];
    }

    function getHeaderOrderedElements() {
      if (isGuest() && currentUser.preferredElementId) {
        const hostEl = getElementById(currentUser.preferredElementId);
        return hostEl ? [hostEl] : [];
      }
      const sortedByScale = getElementsWithScheduleOrShifts(getSortedElements('scaleNum'));
      const prefId = appState.preferredElementId ? Number(appState.preferredElementId) : null;
      if (!prefId) return sortedByScale;
      const prefIdx = sortedByScale.findIndex((el) => Number(el.id) === prefId);
      if (prefIdx <= 0) return sortedByScale;
      const [prefEl] = sortedByScale.splice(prefIdx, 1);
      return [prefEl, ...sortedByScale];
    }

    function getSortedElements(mode = appState.elementsSortMode || 'scaleNum') {
      const copy = [...appState.elements];
      if (mode === 'alpha') {
        return copy.sort((a, b) => {
          const cmp = String(a.name || '').localeCompare(String(b.name || ''), 'pt', { sensitivity: 'base' });
          return cmp !== 0 ? cmp : compareScaleNumbers(a, b);
        });
      }
      if (mode === 'category') {
        return copy.sort((a, b) => {
          const idxA = CATEGORY_RANK_ORDER.indexOf(a.category || '');
          const idxB = CATEGORY_RANK_ORDER.indexOf(b.category || '');
          const rankA = idxA === -1 ? 999 : idxA;
          const rankB = idxB === -1 ? 999 : idxB;
          if (rankA !== rankB) return rankA - rankB;
          const numCmp = compareScaleNumbers(a, b);
          return numCmp !== 0 ? numCmp : String(a.name || '').localeCompare(String(b.name || ''), 'pt', { sensitivity: 'base' });
        });
      }
      return copy.sort((a, b) => {
        const numCmp = compareScaleNumbers(a, b);
        return numCmp !== 0 ? numCmp : String(a.name || '').localeCompare(String(b.name || ''), 'pt', { sensitivity: 'base' });
      });
    }

    function renderElementsManagementList() {
      const list = document.getElementById('elementsManagementList');
      const countLbl = document.getElementById('elementsCountLabel');
      const sortSel = document.getElementById('elementsSortSelect');
      if (sortSel) sortSel.value = appState.elementsSortMode || 'scaleNum';

      const admin = isAdmin();
      const uid = getCurrentUserId();
      const prefId = (appState.preferredElementId ? Number(appState.preferredElementId) : null) || uid;
      const sortedElements = getOrderedElementsForManagementAndPdf();

      countLbl.textContent = sortedElements.length;

      if (admin) {
        const curEditId = document.getElementById('editElementId')?.value || '';
        populateAdminQuickPickSelect(curEditId);
      }

      if (sortedElements.length === 0) {
        list.innerHTML = `<p class="text-xs text-slate-400 bg-slate-800/50 border border-slate-700/70 rounded-xl p-3 text-center">Ainda não existem elementos disponíveis.</p>`;
        return;
      }

      const escapeHtml = (str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      list.innerHTML = sortedElements.map((el, idx) => {
        const isEditing = admin && String(document.getElementById('editElementId')?.value || '') === String(el.id);
        const isPrefLevel2 = !admin && prefId && Number(el.id) === Number(prefId);
        const canCreateGuest = admin || Number(el.id) === uid;
        const elementGuests = canCreateGuest
          ? (appState.guests || []).filter((g) => Number(g.hostElementId) === Number(el.id))
          : [];

        const guestsChipsHtml = elementGuests.length > 0 ? `
          <div class="mt-2 pt-2 border-t border-slate-700/70 space-y-1">
            <div class="text-[10px] font-bold uppercase tracking-wider text-purple-300">Convidados (${elementGuests.length}):</div>
            ${elementGuests.map((g) => `
              <div class="flex items-center justify-between gap-2 bg-slate-900/80 border border-slate-700/70 rounded-lg px-2 py-1.5 text-[11px]">
                <div class="min-w-0 flex-1">
                  <div class="truncate text-slate-200">
                    <strong class="text-white">${escapeHtml(g.name)}</strong> • <span class="text-sky-300">${escapeHtml(g.email)}</span>
                  </div>
                  ${g.notes ? `<div class="text-[10px] text-amber-200/90 mt-0.5 break-words">📝 ${escapeHtml(g.notes)}</div>` : ''}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" data-guest-id="${g.id}" data-host-id="${el.id}" class="btn-edit-host-guest px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-white font-bold text-[10px]">Editar</button>
                  <button type="button" data-guest-id="${g.id}" class="btn-del-host-guest px-2 py-0.5 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 font-bold text-[10px]">✕</button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : '';

        return `
          <div class="bg-slate-800/80 border ${isEditing ? 'border-emerald-400' : (isPrefLevel2 ? 'border-amber-400/70' : 'border-slate-700')} rounded-xl p-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="min-w-0">
                  <div class="font-bold text-white text-xs sm:text-sm truncate flex items-center gap-1.5">
                    ${!admin ? `<span class="text-slate-400 font-semibold">${idx + 1}.</span>` : ''}
                    <span class="truncate">${el.name}</span>
                    ${isPrefLevel2 ? '<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 shrink-0">Preferencial</span>' : ''}
                  </div>
                  <div class="text-[11px] text-slate-300 mt-0.5">
                    Categoria: <span class="text-slate-100 font-medium">${el.category || '—'}</span> •
                    Nr. Escala: <span class="text-emerald-300 font-bold">${el.scaleNum || '—'}</span>${el.scaleName ? ` • Nome Escala: <span class="text-amber-200 font-semibold">${el.scaleName}</span>` : ''} •
                    SRH: <span class="text-slate-100 font-medium">${el.srh || '—'}</span>
                  </div>
                  ${admin ? `
                    <div class="text-[10px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>Email: <strong class="text-sky-300">${el.email || 'Não definido'}</strong></span> •
                      <span class="px-1.5 py-0.5 rounded font-bold ${Number(el.level) === 1 ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-700 text-slate-200'}">Nível ${Number(el.level) === 1 ? '1 (Admin)' : '2'}</span> •
                      <span>${el.password ? '🔑 Pass definida' : '🔓 1.ª entrada'}</span>
                    </div>
                  ` : ''}
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${canCreateGuest ? `
                  <button type="button" data-host-id="${el.id}" title="Criar Convidado (Nível 3)"
                    class="btn-add-guest-for-el px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white">
                    👤+ Convidado
                  </button>
                ` : ''}
                ${admin ? `
                  <button type="button" data-id="${el.id}" class="btn-edit-el px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold text-white">Editar</button>
                  <button type="button" data-id="${el.id}" class="btn-del-el px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 text-xs font-bold">✕</button>
                ` : ''}
              </div>
            </div>
            ${guestsChipsHtml}
          </div>
        `;
      }).join('');

      list.querySelectorAll('.btn-add-guest-for-el').forEach((btn) => {
        btn.addEventListener('click', () => {
          openGuestFormModal(Number(btn.dataset.hostId), null);
        });
      });

      list.querySelectorAll('.btn-edit-host-guest').forEach((btn) => {
        btn.addEventListener('click', () => {
          openGuestFormModal(Number(btn.dataset.hostId), Number(btn.dataset.guestId));
        });
      });

      list.querySelectorAll('.btn-del-host-guest').forEach((btn) => {
        btn.addEventListener('click', () => {
          const g = getGuestById(btn.dataset.guestId);
          if (!g) return;
          openConfirmDialog('Remover Convidado', `Deseja remover o convidado "${g.name}" (${g.email})?`, () => {
            appState.guests = (appState.guests || []).filter((item) => Number(item.id) !== Number(g.id));
            saveState();
            renderElementsManagementList();
            showToast('Convidado removido.');
          });
        });
      });

      if (admin) {
        list.querySelectorAll('.btn-edit-el').forEach((btn) => {
          btn.addEventListener('click', () => {
            const el = getElementById(btn.dataset.id);
            if (!el) return;
            loadElementIntoAdminForm(el, true);
          });
        });

        list.querySelectorAll('.btn-del-el').forEach((btn) => {
          btn.addEventListener('click', () => {
            const el = getElementById(btn.dataset.id);
            if (!el) return;
            openConfirmDialog(
              'Remover Elemento',
              `Deseja remover "${el.name}" e as respetivas escalas atribuídas?`,
              () => {
                appState.elements = appState.elements.filter((item) => Number(item.id) !== Number(el.id));
                appState.schedules.forEach((s) => {
                  if (Number(s.elementId) === Number(el.id) && typeof window.recordDeletedEntity === 'function') {
                    window.recordDeletedEntity('schedule', s.id);
                  }
                });
                appState.schedules = appState.schedules.filter((s) => Number(s.elementId) !== Number(el.id));
                if (Number(appState.preferredElementId) === Number(el.id)) {
                  appState.preferredElementId = null;
                }
                if (Number(appState.selectedElement) === Number(el.id)) {
                  appState.selectedElement = appState.elements[0] ? appState.elements[0].id : null;
                }
                saveState();
                syncControlsUI();
                renderElementsManagementList();
                renderActiveView();
                showToast('Elemento removido.');
              }
            );
          });
        });
      }
    }

    /* ==================== GESTÃO DE CONVIDADOS (NÍVEL 3) ==================== */

    function openGuestFormModal(hostElementId = null, editGuestId = null) {
      if (isGuest()) return;
      const admin = isAdmin();
      const editGuest = editGuestId ? getGuestById(editGuestId) : null;
      const resolvedHostId = editGuest
        ? (editGuest.hostElementId ? Number(editGuest.hostElementId) : null)
        : (hostElementId ? Number(hostElementId) : getCurrentUserId());

      document.getElementById('editGuestId').value = editGuest ? String(editGuest.id) : '';
      document.getElementById('guestHostElementId').value = resolvedHostId ? String(resolvedHostId) : '';
      document.getElementById('guestInputName').value = editGuest ? (editGuest.name || '') : '';
      document.getElementById('guestInputEmail').value = editGuest ? (editGuest.email || '') : '';
      if (document.getElementById('guestInputNotes')) {
        document.getElementById('guestInputNotes').value = editGuest ? (editGuest.notes || '') : '';
      }

      const hostEl = resolvedHostId ? getElementById(resolvedHostId) : null;
      document.getElementById('guestFormModalTitle').textContent = editGuest
        ? `Editar Convidado: ${editGuest.name}`
        : 'Novo Convidado (Nível 3)';
      document.getElementById('guestFormModalSubtitle').textContent = hostEl
        ? `Anfitrião: ${formatElementShortLabel(hostEl)} • Acesso só leitura`
        : 'Convidado Nível 3 • Acesso só leitura';

      const adminWrap = document.getElementById('guestAdminFieldsWrap');
      adminWrap.classList.toggle('hidden', !admin);

      if (admin) {
        document.getElementById('guestInputPassword').value = editGuest ? (editGuest.password || '') : '';
        const prefSel = document.getElementById('guestInputPreferredEl');
        prefSel.innerHTML =
          `<option value="">— Sem Elemento Preferencial (Vê Escalas e Trocas de Todos) —</option>` +
          getAllOrderedElements().map((el) =>
            `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
          ).join('');

        const defaultPref = editGuest
          ? (editGuest.preferredElementId ? String(editGuest.preferredElementId) : '')
          : (resolvedHostId ? String(resolvedHostId) : '');
        prefSel.value = defaultPref;
      }

      document.getElementById('guestFormModal').classList.remove('hidden');
    }

    function closeGuestFormModal() {
      document.getElementById('guestFormModal').classList.add('hidden');
    }

    function saveGuestFromForm() {
      const admin = isAdmin();
      const editId = document.getElementById('editGuestId').value;
      const hostIdRaw = document.getElementById('guestHostElementId').value;
      const name = document.getElementById('guestInputName').value.trim();
      const email = document.getElementById('guestInputEmail').value.trim().toLowerCase();
      const notes = (document.getElementById('guestInputNotes')?.value || '').trim();

      if (!name || !email) {
        showToast('Preencha o Nome do Convidado e o Email.');
        return;
      }

      const dupEl = appState.elements.find((e) => String(e.email || '').trim().toLowerCase() === email);
      if (dupEl) {
        showToast(`O email "${email}" já pertence ao elemento ${dupEl.name}.`);
        return;
      }
      const dupGuest = (appState.guests || []).find(
        (g) => String(g.email || '').trim().toLowerCase() === email && String(g.id) !== String(editId)
      );
      if (dupGuest) {
        showToast(`O email "${email}" já pertence ao convidado ${dupGuest.name}.`);
        return;
      }

      const hostElementId = hostIdRaw ? Number(hostIdRaw) : getCurrentUserId();
      const password = admin ? (document.getElementById('guestInputPassword').value || '').trim() : '';
      const prefVal = admin ? document.getElementById('guestInputPreferredEl').value : String(hostElementId || '');
      const preferredElementId = prefVal ? Number(prefVal) : null;

      if (!Array.isArray(appState.guests)) appState.guests = [];

      if (editId) {
        const g = getGuestById(editId);
        if (g) {
          g.name = name;
          g.email = email;
          g.notes = notes;
          if (admin) {
            g.password = password;
            g.preferredElementId = preferredElementId;
          }
        }
        showToast('Convidado atualizado.');
      } else {
        appState.guests.push({
          id: appState.nextGuestId++,
          name,
          email,
          notes,
          password,
          level: 3,
          hostElementId: hostElementId || null,
          preferredElementId: admin ? preferredElementId : (hostElementId || null),
          createdByLevel: admin ? 1 : 2
        });
        showToast(`Convidado "${name}" criado (Nível 3).`);
      }

      saveState();
      closeGuestFormModal();
      if (!document.getElementById('elementsModal').classList.contains('hidden')) {
        renderElementsManagementList();
      }
      if (!document.getElementById('guestsModal').classList.contains('hidden')) {
        renderGuestsManagementList();
      }
    }

    function openGuestsModal() {
      if (!isAdmin()) {
        showToast('Acesso reservado ao Administrador (Nível 1).');
        return;
      }
      renderGuestsManagementList();
      document.getElementById('guestsModal').classList.remove('hidden');
    }

    function closeGuestsModal() {
      document.getElementById('guestsModal').classList.add('hidden');
    }

    function renderGuestsManagementList() {
      const list = document.getElementById('guestsManagementList');
      const countLbl = document.getElementById('guestsCountLabel');
      const guests = Array.isArray(appState.guests) ? appState.guests : [];
      countLbl.textContent = guests.length;

      if (guests.length === 0) {
        list.innerHTML = `<p class="text-xs text-slate-400 bg-slate-800/50 border border-slate-700/70 rounded-xl p-4 text-center">Ainda não existem convidados (Nível 3) registados.</p>`;
        return;
      }

      const escapeHtml = (str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      list.innerHTML = guests.map((g) => {
        const hostEl = g.hostElementId ? getElementById(g.hostElementId) : null;
        const prefEl = g.preferredElementId ? getElementById(g.preferredElementId) : null;
        const accessBadge = prefEl
          ? `<span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-400/40 font-bold">Preferencial: ${formatElementShortLabel(prefEl)}</span>`
          : `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold">Acesso Global (Todos os Elementos)</span>`;

        return `
          <div class="bg-slate-800/80 border border-slate-700 rounded-xl p-3 flex items-center justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="font-bold text-white text-xs sm:text-sm truncate">${escapeHtml(g.name)}</div>
              <div class="text-[11px] text-slate-300 flex flex-wrap items-center gap-1.5">
                <span>Email: <strong class="text-sky-300">${escapeHtml(g.email)}</strong></span> •
                <span>Anfitrião: <strong class="text-slate-100">${hostEl ? formatElementShortLabel(hostEl) : 'Administrador'}</strong></span> •
                <span>${g.password ? '🔑 Pass definida' : '🔓 1.ª entrada'}</span>
              </div>
              ${g.notes ? `<div class="text-[11px] text-amber-200/90 break-words">📝 ${escapeHtml(g.notes)}</div>` : ''}
              <div class="text-[10px]">${accessBadge}</div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-id="${g.id}" class="btn-edit-guest px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold text-white">Editar</button>
              <button type="button" data-id="${g.id}" class="btn-del-guest px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 text-xs font-bold">✕</button>
            </div>
          </div>
        `;
      }).join('');

      list.querySelectorAll('.btn-edit-guest').forEach((btn) => {
        btn.addEventListener('click', () => openGuestFormModal(null, Number(btn.dataset.id)));
      });

      list.querySelectorAll('.btn-del-guest').forEach((btn) => {
        btn.addEventListener('click', () => {
          const g = getGuestById(btn.dataset.id);
          if (!g) return;
          openConfirmDialog('Remover Convidado', `Deseja remover "${g.name}" (${g.email})?`, () => {
            appState.guests = (appState.guests || []).filter((item) => Number(item.id) !== Number(g.id));
            saveState();
            renderGuestsManagementList();
            showToast('Convidado removido.');
          });
        });
      });
    }

    function commitSaveElement(editId, name, category, scaleNum, scaleName, srh, isPreferred = false, email = '', level = 2, password = '') {
      if (editId) {
        const el = getElementById(editId);
        if (el) {
          el.name = name;
          el.category = category;
          el.scaleNum = scaleNum;
          el.scaleName = scaleName;
          el.srh = srh;
          el.email = email;
          el.level = Number(level) === 1 ? 1 : 2;
          el.password = password;
        }
        showToast('Elemento atualizado.');
      } else {
        const newEl = {
          id: appState.nextElementId++,
          name,
          category,
          scaleNum,
          scaleName,
          srh,
          email,
          level: Number(level) === 1 ? 1 : 2,
          password
        };
        appState.elements.push(newEl);
        if (!appState.selectedElement) {
          appState.selectedElement = newEl.id;
        }
        showToast('Elemento adicionado.');
      }

      saveState();
      if (isAdmin() && typeof pushToAppsScript === 'function') {
        pushToAppsScript('saveAll', true);
      }
      resetElementForm();
      syncControlsUI();
      renderElementsManagementList();
      renderActiveView();
    }

    function saveElementFromForm() {
      const editId = document.getElementById('editElementId').value;
      const name = document.getElementById('elInputName').value.trim();
      const category = document.getElementById('elInputCategory').value;
      const scaleNum = document.getElementById('elInputScaleNum').value.trim();
      const scaleName = document.getElementById('elInputScaleName').value.trim();
      const srh = document.getElementById('elInputSRH').value.trim();
      const email = (document.getElementById('elInputEmail')?.value || '').trim().toLowerCase();
      const level = Number(document.getElementById('elInputLevel')?.value || 2);
      const password = (document.getElementById('elInputPassword')?.value || '').trim();
      const isPreferred = false;

      if (!name) {
        showToast('Introduza o Nome do elemento.');
        focusElementNameInputAtTop();
        return;
      }

      if (email) {
        const dupEmail = appState.elements.find(
          (el) => String(el.email || '').trim().toLowerCase() === email && String(el.id) !== String(editId)
        );
        if (dupEmail) {
          showToast(`O email "${email}" já está atribuído a ${dupEmail.name}.`);
          return;
        }
      }

      if (scaleNum) {
        const duplicateEl = appState.elements.find(
          (el) => String(el.scaleNum || '').trim() === scaleNum && String(el.id) !== String(editId)
        );

        if (duplicateEl) {
          openChoiceDialog({
            title: 'Nr. Escala Duplicado',
            text: `O elemento "${duplicateEl.name}" já tem o Nr. Escala "${scaleNum}". Deseja substituir e atribuir um novo Nr. Escala ao elemento "${duplicateEl.name}"?`,
            inputLabel: `Novo Nr. Escala para ${getFirstAndLastName(duplicateEl.name)} (pode deixar vazio):`,
            inputDefault: '',
            buttons: [
              {
                label: 'Não (Cancelar)',
                className: 'flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs'
              },
              {
                label: 'Sim, Substituir',
                className: 'flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs',
                onClick: (newOtherScaleNum) => {
                  if (newOtherScaleNum && newOtherScaleNum === scaleNum) {
                    showToast('O novo número não pode ser igual ao que está a atribuir.');
                    return false;
                  }
                  if (newOtherScaleNum) {
                    const anotherConflict = appState.elements.find(
                      (el) => String(el.scaleNum || '').trim() === newOtherScaleNum && el.id !== duplicateEl.id
                    );
                    if (anotherConflict) {
                      showToast(`O Nr. Escala "${newOtherScaleNum}" também já pertence a ${anotherConflict.name}.`);
                      return false;
                    }
                  }
                  duplicateEl.scaleNum = newOtherScaleNum || '';
                  commitSaveElement(editId, name, category, scaleNum, scaleName, srh, isPreferred, email, level, password);
                  return true;
                }
              }
            ]
          });
          return;
        }
      }

      commitSaveElement(editId, name, category, scaleNum, scaleName, srh, isPreferred, email, level, password);
    }

    function exportElementsOnlyJSON() {
      if (appState.elements.length === 0) {
        showToast('Não existem elementos para exportar.');
        return;
      }
      const payload = {
        type: 'turnos_ep_elements_backup',
        exportedAt: new Date().toISOString(),
        elements: appState.elements
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `elementos_turnos_ep_${formatDateISO(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`${appState.elements.length} elemento(s) exportado(s)!`);
    }

    function importElementsOnlyJSON(file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target.result);
          const incoming = Array.isArray(parsed)
            ? parsed
            : (Array.isArray(parsed?.elements) ? parsed.elements : null);

          if (!incoming) {
            showToast('Ficheiro inválido: lista de elementos não encontrada.');
            return;
          }

          let added = 0;
          let updated = 0;

          incoming.forEach((rawEl) => {
            const name = String(rawEl?.name || '').trim();
            if (!name) return;
            const category = String(rawEl?.category || 'Guarda').trim();
            const scaleNum = String(rawEl?.scaleNum || '').trim();
            const scaleName = String(rawEl?.scaleName || rawEl?.nomeEscala || '').trim();
            const srh = String(rawEl?.srh || '').trim();
            const email = String(rawEl?.email || '').trim().toLowerCase();
            const level = Number(rawEl?.level) === 1 ? 1 : 2;
            const password = String(rawEl?.password || '').trim();

            const existing = appState.elements.find((cur) =>
              (scaleNum && cur.scaleNum && cur.scaleNum === scaleNum) ||
              cur.name.toLowerCase() === name.toLowerCase()
            );

            if (existing) {
              existing.name = name;
              existing.category = category;
              existing.scaleNum = scaleNum;
              if (scaleName) existing.scaleName = scaleName;
              existing.srh = srh;
              if (email) existing.email = email;
              if (rawEl?.level !== undefined) existing.level = level;
              if (password) existing.password = password;
              updated++;
            } else {
              const created = {
                id: appState.nextElementId++,
                name,
                category,
                scaleNum,
                scaleName,
                srh,
                email,
                level,
                password
              };
              appState.elements.push(created);
              if (!appState.selectedElement) appState.selectedElement = created.id;
              added++;
            }
          });

          saveState();
          syncControlsUI();
          renderElementsManagementList();
          renderActiveView();
          showToast(`Importação concluída: ${added} novo(s), ${updated} atualizado(s).`);
        } catch (err) {
          showToast('Erro ao ler ficheiro JSON de elementos.');
        }
      };
      reader.readAsText(file);
    }

    /* ==================== MENU 2: ESCALA (SOBREPOSIÇÃO, FUSÃO E ORDEM DECRESCENTE) ==================== */

    function updateScheduleApplyButtonState() {
      const elSel = document.getElementById('scheduleElementSelect');
      const startInp = document.getElementById('scheduleStartDate');
      const endInp = document.getElementById('scheduleEndDate');
      const cycleSel = document.getElementById('scheduleStartCycleSelect');
      const applyBtn = document.getElementById('btnApplyElementSchedule');
      if (!elSel || !startInp || !endInp || !cycleSel || !applyBtn) return;

      const elVal = String(elSel.value || '').trim();
      const startVal = String(startInp.value || '').trim();
      const endVal = String(endInp.value || '').trim();
      const cycleVal = String(cycleSel.value ?? '').trim();

      const endValid = !endVal || !startVal || endVal >= startVal;
      const isReady = Boolean(elVal && startVal && cycleVal !== '' && endValid);
      applyBtn.disabled = !isReady;
    }

    function syncScheduleFilterBarUI() {
      const ordered = getHeaderOrderedElements();
      const filterSel = document.getElementById('scheduleFilterElementSelect');
      if (filterSel) {
        if (ordered.length === 0) {
          filterSel.innerHTML = `<option value="">Sem elementos</option>`;
          filterSel.disabled = true;
        } else {
          filterSel.disabled = false;
          filterSel.innerHTML = ordered.map((el) =>
            `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
          ).join('');
          if (!scheduleFilterElementId || !getElementById(scheduleFilterElementId)) {
            scheduleFilterElementId = Number(ordered[0].id);
          }
          filterSel.value = String(scheduleFilterElementId);
        }
      }

      const btnInd = document.getElementById('btnScheduleFilterIndividual');
      const btnAll = document.getElementById('btnScheduleFilterAll');
      const activeCls = 'px-2.5 py-1 text-[11px] font-bold rounded-md bg-indigo-600 text-white shadow-xs transition';
      const inactiveCls = 'px-2.5 py-1 text-[11px] font-semibold rounded-md text-slate-300 hover:text-white transition';
      if (btnInd) btnInd.className = scheduleFilterMode === 'individual' ? activeCls : inactiveCls;
      if (btnAll) btnAll.className = scheduleFilterMode === 'all' ? activeCls : inactiveCls;
    }

    function syncScheduleCycleDropdown(defaultVal = '') {
      const cycleSel = document.getElementById('scheduleStartCycleSelect');
      if (!cycleSel) return;
      const ferCfg = getShiftConfig('FER');
      const ferHours = ferCfg.hours ? ` — ${ferCfg.hours}` : '';
      const fltCfg = getShiftConfig('FLT');
      const fltHours = fltCfg.hours ? ` — ${fltCfg.hours}` : '';
      cycleSel.innerHTML = `
        <option value="">-- Selecione o Turno Inicial --</option>
        <option value="0">1.º Dia: ${getShiftConfig('T0').code} — ${getShiftConfig('T0').hours || '00:00 - 08:00'}</option>
        <option value="1">2.º Dia: ${getShiftConfig('F').label || 'Folga'} (${getShiftConfig('F').code})</option>
        <option value="2">3.º Dia: ${getShiftConfig('T1').code} — ${getShiftConfig('T1').hours || '08:00 - 16:00'}</option>
        <option value="3">4.º Dia: ${getShiftConfig('T2').code} — ${getShiftConfig('T2').hours || '08:00 - 19:00'}</option>
        <option value="4">5.º Dia: ${getShiftConfig('T3').code} — ${getShiftConfig('T3').hours || '16:00 - 00:00'}</option>
        <option value="5">6.º Dia: ${getShiftConfig('F').label || 'Folga'} (${getShiftConfig('F').code})</option>
        <option value="FER">${ferCfg.label || 'Férias'} (${ferCfg.code})${ferHours}</option>
        <option value="FLT">${fltCfg.label || 'Falta'} (${fltCfg.code})${fltHours}</option>
      `;
      cycleSel.value = Array.from(cycleSel.options).some((o) => o.value === String(defaultVal)) ? String(defaultVal) : '';
    }

    function clearScheduleFormInputs() {
      const sel = document.getElementById('scheduleElementSelect');
      if (sel) {
        if (!isAdmin() && getCurrentUserId()) {
          sel.value = String(getCurrentUserId());
          sel.disabled = true;
        } else {
          sel.value = '';
          sel.disabled = false;
        }
      }
      const startInp = document.getElementById('scheduleStartDate');
      if (startInp) startInp.value = '';
      const endInp = document.getElementById('scheduleEndDate');
      if (endInp) endInp.value = '';
      const cycleSel = document.getElementById('scheduleStartCycleSelect');
      if (cycleSel) cycleSel.value = '';
      updateScheduleApplyButtonState();
    }

    function resetScheduleForm() {
      const editInp = document.getElementById('editScheduleId');
      if (editInp) editInp.value = '';
      const banner = document.getElementById('scheduleEditBanner');
      if (banner) banner.classList.add('hidden');
      clearScheduleFormInputs();
      const applyBtn = document.getElementById('btnApplyElementSchedule');
      if (applyBtn) {
        applyBtn.textContent = 'Aplicar Escala ao Elemento';
        applyBtn.className = 'w-full py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold transition shadow';
      }
      updateScheduleApplyButtonState();
      renderAssignedSchedulesList();
    }

    function startEditAssignedSchedule(scheduleId) {
      const sch = appState.schedules.find((s) => Number(s.id) === Number(scheduleId));
      if (!sch) return;
      if (!isAdmin() && Number(sch.elementId) !== getCurrentUserId()) {
        showToast('Só pode editar a sua própria escala.');
        return;
      }

      document.getElementById('editScheduleId').value = String(sch.id);
      const sel = document.getElementById('scheduleElementSelect');
      if (Array.from(sel.options).some((o) => Number(o.value) === Number(sch.elementId))) {
        sel.value = String(sch.elementId);
      }
      document.getElementById('scheduleStartDate').value = sch.startDate;
      document.getElementById('scheduleEndDate').value = sch.autoRolling ? '' : sch.endDate;

      const cycleSel = document.getElementById('scheduleStartCycleSelect');
      const cycleVal = String(sch.startCycleIndex);
      if (Array.from(cycleSel.options).some((o) => o.value === cycleVal)) {
        cycleSel.value = cycleVal;
      }

      const elObj = getElementById(sch.elementId);
      const elName = elObj ? getFirstAndLastName(elObj.name) : 'Elemento';
      document.getElementById('scheduleEditTitle').textContent = `A editar: ${elName} (${formatDatePT(sch.startDate)})`;
      document.getElementById('scheduleEditBanner').classList.remove('hidden');

      const applyBtn = document.getElementById('btnApplyElementSchedule');
      applyBtn.textContent = 'Guardar Alterações da Escala';
      applyBtn.className = 'w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold transition shadow';

      updateScheduleApplyButtonState();
      renderAssignedSchedulesList();
      const modalBody = document.querySelector('#scheduleModal > div > div.overflow-y-auto');
      if (modalBody) modalBody.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function openScheduleModal() {
      if (appState.elements.length === 0) {
        showToast('Adicione primeiro os elementos no menu Elementos.');
        openElementsModal();
        return;
      }

      const ordered = getHeaderOrderedElements();
      scheduleFilterElementId = ordered[0] ? Number(ordered[0].id) : null;
      scheduleFilterMode = 'individual';
      syncScheduleFilterBarUI();

      syncScheduleCycleDropdown('');
      const sel = document.getElementById('scheduleElementSelect');
      sel.innerHTML = `<option value="">-- Selecione o Elemento --</option>` + getAllOrderedElements().map((el) =>
        `<option value="${el.id}">${el.scaleNum ? `[${el.scaleNum}] ` : ''}${getFirstAndLastName(el.name)}${el.category ? ` — ${el.category}` : ''}</option>`
      ).join('');
      sel.disabled = false;
      sel.value = '';

      resetScheduleForm();
      if (!isAdmin() && getCurrentUserId()) {
        const uid = getCurrentUserId();
        sel.value = String(uid);
        sel.disabled = true;
        scheduleFilterElementId = uid;
        scheduleFilterMode = 'individual';
        syncScheduleFilterBarUI();
        renderAssignedSchedulesList();
        updateScheduleApplyButtonState();
      }
      document.getElementById('scheduleModal').classList.remove('hidden');
    }

    function closeScheduleModal() {
      resetScheduleForm();
      document.getElementById('scheduleModal').classList.add('hidden');
    }

    function renderAssignedSchedulesList() {
      const container = document.getElementById('assignedSchedulesList');
      const filteredSchedules = scheduleFilterMode === 'individual' && scheduleFilterElementId
        ? appState.schedules.filter((s) => Number(s.elementId) === Number(scheduleFilterElementId))
        : appState.schedules;

      if (filteredSchedules.length === 0) {
        const emptyMsg = scheduleFilterMode === 'individual'
          ? 'Nenhuma escala atribuída para este elemento.'
          : 'Nenhuma escala atribuída. Selecione um elemento acima e aplique entre Data Inicial e Data Final.';
        container.innerHTML = `<p class="text-xs text-slate-400 bg-slate-800/50 border border-slate-700/70 rounded-xl p-3 text-center">${emptyMsg}</p>`;
        return;
      }

      const ferCfg = getShiftConfig('FER');
      const fltCfg = getShiftConfig('FLT');
      const cycleLabels = {
        0: `${getShiftConfig('T0').code} (${getShiftConfig('T0').hours || '00:00-08:00'})`,
        1: `${getShiftConfig('F').label || 'Folga'} (${getShiftConfig('F').code})`,
        2: `${getShiftConfig('T1').code} (${getShiftConfig('T1').hours || '08:00-16:00'})`,
        3: `${getShiftConfig('T2').code} (${getShiftConfig('T2').hours || '08:00-19:00'})`,
        4: `${getShiftConfig('T3').code} (${getShiftConfig('T3').hours || '16:00-00:00'})`,
        5: `${getShiftConfig('F').label || 'Folga'} (${getShiftConfig('F').code})`,
        FER: `${ferCfg.label || 'Férias'} (${ferCfg.code}${ferCfg.hours ? ` • ${ferCfg.hours}` : ''})`,
        FLT: `${fltCfg.label || 'Falta'} (${fltCfg.code}${fltCfg.hours ? ` • ${fltCfg.hours}` : ''})`
      };

      const sortedSchedules = [...filteredSchedules].sort((a, b) => {
        if (b.startDate !== a.startDate) return b.startDate.localeCompare(a.startDate);
        return Number(b.id) - Number(a.id);
      });

      const editingId = document.getElementById('editScheduleId') ? document.getElementById('editScheduleId').value : '';

      container.innerHTML = sortedSchedules.map((sch) => {
        const el = getElementById(sch.elementId);
        const elLabel = el ? `${getFirstAndLastName(el.name)}${el.scaleNum ? ` [${el.scaleNum}]` : ''}` : 'Elemento';
        const codeStr = String(sch.startCycleIndex).toUpperCase();
        const isAbs = isAbsenceScheduleCode(codeStr);
        const startLabel = cycleLabels[sch.startCycleIndex] || cycleLabels[0];
        const isBeingEdited = editingId && Number(editingId) === Number(sch.id);
        const badgeColorClass = codeStr === 'FLT' ? 'text-rose-300' : (codeStr === 'FER' ? 'text-amber-300' : 'text-indigo-300');
        return `
          <div data-id="${sch.id}" class="schedule-item-card cursor-pointer bg-slate-800/80 hover:bg-slate-700/80 border ${isBeingEdited ? 'border-emerald-400 ring-1 ring-emerald-400/50' : 'border-slate-700 hover:border-indigo-400/60'} rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs transition">
            <div class="min-w-0 flex-1">
              <div class="font-bold text-white flex items-center gap-1.5">
                <span>${elLabel}</span>
                <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded ${isBeingEdited ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'}">${isBeingEdited ? 'Em edição' : 'Editar'}</span>
              </div>
              <div class="text-[11px] text-slate-300">
                ${formatDatePT(sch.startDate)} → ${sch.autoRolling ? `Contínuo 3 anos (até ${formatDatePT(sch.endDate)})` : formatDatePT(sch.endDate)} • ${isAbs ? 'Período:' : 'Início:'} <span class="${badgeColorClass} font-semibold">${startLabel}</span>
              </div>
            </div>
            ${(isAdmin() || Number(sch.elementId) === getCurrentUserId()) ? `<button type="button" data-id="${sch.id}" class="btn-del-schedule px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 font-bold shrink-0">✕</button>` : ''}
          </div>
        `;
      }).join('');

      container.querySelectorAll('.schedule-item-card').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.btn-del-schedule')) return;
          startEditAssignedSchedule(Number(card.dataset.id));
        });
      });

      container.querySelectorAll('.btn-del-schedule').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = Number(btn.dataset.id);
          const sch = appState.schedules.find((s) => Number(s.id) === id);
          if (!sch) return;

          const el = getElementById(sch.elementId);
          const elLabel = el ? formatElementShortLabel(el) : 'Elemento';
          const codeStr = String(sch.startCycleIndex).toUpperCase();
          const isAbs = isAbsenceScheduleCode(codeStr);
          const startLabel = cycleLabels[sch.startCycleIndex] || cycleLabels[0];

          const confirmMsg =
            `Tem a certeza que pretende eliminar esta Escala?\n\n` +
            `• Elemento: ${elLabel}\n` +
            `• Data Início: ${formatDatePT(sch.startDate)}\n` +
            `• Data Fim: ${formatDatePT(sch.endDate)}\n` +
            `• ${isAbs ? 'Período' : 'Turno Inicial'}: ${startLabel}`;

          openConfirmDialog('Eliminar Escala', confirmMsg, () => {
            if (typeof window.recordDeletedEntity === 'function') {
              window.recordDeletedEntity('schedule', id);
            }
            appState.schedules = appState.schedules.filter((s) => Number(s.id) !== id);
            if (document.getElementById('editScheduleId') && Number(document.getElementById('editScheduleId').value) === id) {
              resetScheduleForm();
            }
            saveState();
            renderAssignedSchedulesList();
            renderActiveView();
            showToast('Escala removida.');
          });
        });
      });
    }

    function finalizeScheduleInsert(elementId, startDate, endDate, startCycleIndex, mergeAdjacent = false, wasEditing = false, autoRolling = false) {
      let finalStart = startDate;
      let finalEnd = endDate;
      let finalCycleIdx = startCycleIndex;
      let finalAutoRolling = Boolean(autoRolling);

      if (mergeAdjacent) {
        let changed = true;
        while (changed) {
          changed = false;
          for (let i = 0; i < appState.schedules.length; i++) {
            const sch = appState.schedules[i];
            if (Number(sch.elementId) !== Number(elementId)) continue;
            const isTouchingOrOverlapping =
              addDaysISO(sch.endDate, 1) >= finalStart &&
              addDaysISO(finalEnd, 1) >= sch.startDate;

            const existingAbs = isAbsenceScheduleCode(sch.startCycleIndex) ? String(sch.startCycleIndex).toUpperCase() : 'CYCLE';
            const newAbs = isAbsenceScheduleCode(finalCycleIdx) ? String(finalCycleIdx).toUpperCase() : 'CYCLE';

            if (isTouchingOrOverlapping && existingAbs === newAbs) {
              if (sch.startDate < finalStart) {
                finalStart = sch.startDate;
                finalCycleIdx = sch.startCycleIndex;
              }
              if (sch.endDate > finalEnd) {
                finalEnd = sch.endDate;
                if (sch.autoRolling) finalAutoRolling = true;
              }
              if (typeof window.recordDeletedEntity === 'function') {
                window.recordDeletedEntity('schedule', sch.id);
              }
              appState.schedules.splice(i, 1);
              changed = true;
              break;
            }
          }
        }
      }

      appState.schedules.push({
        id: Date.now() + Math.floor(Math.random() * 1000),
        elementId,
        startDate: finalStart,
        endDate: finalEnd,
        startCycleIndex: finalCycleIdx,
        autoRolling: finalAutoRolling
      });

      advanceRollingSchedulesToToday(false);
      appState.selectedElement = elementId;
      saveState();
      resetScheduleForm();
      syncControlsUI();
      renderAssignedSchedulesList();
      renderActiveView();
      if (mergeAdjacent) {
        showToast('Escala aplicada e fundida num único registo!');
      } else if (finalAutoRolling) {
        showToast(wasEditing ? 'Escala contínua (3 anos) atualizada!' : 'Escala aplicada até 3 anos à frente (avanço automático diário)!');
      } else {
        showToast(wasEditing ? 'Escala atualizada com sucesso!' : 'Escala aplicada com sucesso!');
      }
    }

    function applyElementSchedule() {
      const editScheduleId = document.getElementById('editScheduleId') ? document.getElementById('editScheduleId').value : '';
      const isEditing = Boolean(editScheduleId);
      const elementId = Number(document.getElementById('scheduleElementSelect').value);
      const startDate = document.getElementById('scheduleStartDate').value;
      const rawEndDate = document.getElementById('scheduleEndDate').value;
      const autoRollingEnd = !rawEndDate;
      const todayISO = formatDateISO(new Date());
      const rollingBaseISO = startDate > todayISO ? startDate : todayISO;
      const endDate = rawEndDate || getThreeYearsAheadISO(rollingBaseISO);
      const rawCycleVal = document.getElementById('scheduleStartCycleSelect').value;
      const startCycleIndex = isAbsenceScheduleCode(rawCycleVal) ? String(rawCycleVal).toUpperCase() : Number(rawCycleVal);

      if (!elementId || !startDate || rawCycleVal === '') {
        showToast('Preencha o Elemento, Data Inicial e Turno na Data Inicial.');
        return;
      }
      if (!isAdmin() && Number(elementId) !== getCurrentUserId()) {
        showToast('Só pode introduzir ou alterar a sua própria escala.');
        return;
      }
      if (rawEndDate && rawEndDate < startDate) {
        showToast('A Data Final deve ser igual ou posterior à Data Inicial (ou ficar vazia para 3 anos).');
        return;
      }

      const overlapping = appState.schedules.filter(
        (s) => Number(s.id) !== Number(editScheduleId) && Number(s.elementId) === elementId && rangesOverlap(startDate, endDate, s.startDate, s.endDate)
      );

      if (overlapping.length > 0) {
        const elObj = getElementById(elementId);
        const elName = elObj ? getFirstAndLastName(elObj.name) : 'este elemento';
        openChoiceDialog({
          title: 'Escala Coincidente Detetada',
          text: `${elName} já tem escala registada em datas coincidentes (${formatDatePT(overlapping[0].startDate)} a ${formatDatePT(overlapping[0].endDate)}). Deseja substituir as datas coincidentes?`,
          buttons: [
            {
              label: 'Cancelar',
              className: 'flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs'
            },
            {
              label: 'Sim, Substituir',
              className: 'flex-1 py-2.5 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold text-xs',
              onClick: () => {
                const updated = [];
                appState.schedules.forEach((sch) => {
                  if (Number(sch.id) === Number(editScheduleId)) {
                    if (typeof window.recordDeletedEntity === 'function') {
                      window.recordDeletedEntity('schedule', sch.id);
                    }
                    return;
                  }
                  if (Number(sch.elementId) !== elementId || !rangesOverlap(startDate, endDate, sch.startDate, sch.endDate)) {
                    updated.push(sch);
                    return;
                  }
                  if (typeof window.recordDeletedEntity === 'function') {
                    window.recordDeletedEntity('schedule', sch.id);
                  }
                  if (sch.startDate < startDate) {
                    updated.push({
                      ...sch,
                      id: sch.id + 1,
                      endDate: addDaysISO(startDate, -1)
                    });
                  }
                  if (sch.endDate > endDate) {
                    const newStart = addDaysISO(endDate, 1);
                    const shiftOffset = diffDays(sch.startDate, newStart);
                    updated.push({
                      ...sch,
                      id: sch.id + 2,
                      startDate: newStart,
                      startCycleIndex: isAbsenceScheduleCode(sch.startCycleIndex) ? String(sch.startCycleIndex).toUpperCase() : mod(Number(sch.startCycleIndex) + shiftOffset, 6)
                    });
                  }
                });
                appState.schedules = updated;

                setTimeout(() => {
                  openChoiceDialog({
                    title: 'Fundir Registos de Escala?',
                    text: 'Deseja fundir os períodos contíguos deste elemento em um único registo de escala?',
                    buttons: [
                      {
                        label: 'Não, Manter Separados',
                        className: 'flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs',
                        onClick: () => finalizeScheduleInsert(elementId, startDate, endDate, startCycleIndex, false, isEditing, autoRollingEnd)
                      },
                      {
                        label: 'Sim, Fundir Num Registo',
                        className: 'flex-1 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs',
                        onClick: () => finalizeScheduleInsert(elementId, startDate, endDate, startCycleIndex, true, isEditing, autoRollingEnd)
                      }
                    ]
                  });
                }, 60);

                return true;
              }
            }
          ]
        });
        return;
      }

      if (isEditing) {
        if (typeof window.recordDeletedEntity === 'function') {
          window.recordDeletedEntity('schedule', Number(editScheduleId));
        }
        appState.schedules = appState.schedules.filter((s) => Number(s.id) !== Number(editScheduleId));
      }
      finalizeScheduleInsert(elementId, startDate, endDate, startCycleIndex, false, isEditing, autoRollingEnd);
    }

    /* ==================== MENU 3: TROCAS (ORDEM DECRESCENTE & PRIMEIRO/ÚLTIMO NOME) ==================== */


    function hasLaunchedScheduleCoveringDate(elementId, dateISO) {
      const elId = Number(elementId);
      if (!elId || !dateISO) return false;
      const manual = getManualItemsForElement(elId, dateISO);
      if (manual !== null) {
        return manual.some((it) => WORK_SHIFT_CODES.includes(it.code));
      }
      return appState.schedules.some((sch) =>
        Number(sch.elementId) === elId &&
        dateISO >= sch.startDate &&
        dateISO <= sch.endDate
      );
    }

    function getLaunchedShiftCodeOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      if (!elId || !dateISO) return null;
      const manual = getManualItemsForElement(elId, dateISO);
      if (manual !== null) {
        const abs = manual.find((it) => isAbsenceScheduleCode(it.code));
        if (abs) return String(abs.code).toUpperCase();
        const work = manual.find((it) => WORK_SHIFT_CODES.includes(it.code));
        if (work) return work.code;
        return 'F';
      }
      for (let i = appState.schedules.length - 1; i >= 0; i--) {
        const sch = appState.schedules[i];
        if (Number(sch.elementId) !== elId) continue;
        if (dateISO >= sch.startDate && dateISO <= sch.endDate) {
          if (isAbsenceScheduleCode(sch.startCycleIndex)) return String(sch.startCycleIndex).toUpperCase();
          const d = diffDays(sch.startDate, dateISO);
          const idx = mod(Number(sch.startCycleIndex) + d, 6);
          return CYCLE_SEQUENCE[idx];
        }
      }
      return null;
    }

    function getCertasRequiredShiftForSlot(slot) {
      if (activeCertasSubType === '1_2') {
        if (slot === 'A') return 'T3';
        if (slot === 'B') return 'T1';
        if (slot === 'C') return 'T0';
        return null;
      }
      const elev = document.getElementById('swap24Elevador').value;
      if (elev === '16-00') {
        if (slot === 'A') return 'T3';
        if (slot === 'B') return 'T1';
        if (slot === 'C') return 'T0';
        return null;
      }
      if (elev === '08-16') {
        if (slot === 'A') return 'T1';
        if (slot === 'B') return 'T3';
        if (slot === 'C') return 'T0';
        return null;
      }
      return null;
    }

    function getEligibleElementsForCertasSlot(slot, startDate) {
      const reqShift = getCertasRequiredShiftForSlot(slot);
      if (!startDate) return [];
      const ordered = getHeaderOrderedElements();
      return ordered.filter((el) => {
        if (!hasLaunchedScheduleCoveringDate(el.id, startDate)) return false;
        const shiftCode = getLaunchedShiftCodeOnDate(el.id, startDate);
        if (!shiftCode || isAbsenceScheduleCode(shiftCode) || shiftCode === 'F') return false;
        if (reqShift) return shiftCode === reqShift;
        return WORK_SHIFT_CODES.includes(shiftCode);
      });
    }

    function refreshCertasElementSelectors() {
      const startDate = document.getElementById('swapStartDate').value;
      const slots = [
        { id: 'swapElA', slot: 'A', baseLabel: 'Elemento A' },
        { id: 'swapElB', slot: 'B', baseLabel: 'Elemento B' },
        { id: 'swapElC', slot: 'C', baseLabel: 'Elemento C' }
      ];

      slots.forEach(({ id, slot, baseLabel }) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const prevVal = sel.value;
        const reqShift = getCertasRequiredShiftForSlot(slot);

        if (!startDate) {
          sel.innerHTML = `<option value="">-- Selecione a Data Inicial --</option>`;
          sel.value = '';
          return;
        }

        if (activeCertasSubType === '2_4' && !document.getElementById('swap24Elevador').value) {
          sel.innerHTML = `<option value="">-- Selecione o Elevador --</option>`;
          sel.value = '';
          return;
        }

        const eligible = getEligibleElementsForCertasSlot(slot, startDate);
        const suffix = reqShift ? ` (${reqShift})` : '';
        if (eligible.length === 0) {
          sel.innerHTML = `<option value="">Sem elementos com${suffix} na Data Inicial</option>`;
          sel.value = '';
          return;
        }

        sel.innerHTML = `<option value="">-- ${baseLabel}${suffix} --</option>` + eligible.map((el) =>
          `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
        ).join('');

        sel.value = eligible.some((el) => String(el.id) === prevVal) ? prevVal : '';
      });

      updateSwapButtonsDisabledState();
    }

    let menuNormalSelectedTargets = new Set();

    function refreshMenuNormalBroadcastChecklist() {
      const dataTroca = document.getElementById('swapStartDate').value;
      const el1Id = Number(document.getElementById('normalEl1').value);
      const shift1Code = document.getElementById('normalShiftCode1').value;
      const searchInp = document.getElementById('normalTargetSearchInput');
      const checklistEl = document.getElementById('normalTargetChecklist');
      const selectAllBtn = document.getElementById('btnNormalSelectAllTargets');
      if (!checklistEl) return;

      if (!dataTroca || !el1Id || !shift1Code) {
        checklistEl.innerHTML = `<p class="text-[11px] text-slate-400 text-center py-2">Selecione a Data da Troca, Elemento 1 e Turno.</p>`;
        updateSwapButtonsDisabledState();
        return;
      }

      const eligible = getEligibleNormalSwapCoveringElements(el1Id, shift1Code, dataTroca, '');
      eligible.forEach((el) => { el._previewDateISO = dataTroca; });
      const validIds = new Set(eligible.map((e) => Number(e.id)));
      menuNormalSelectedTargets = new Set(Array.from(menuNormalSelectedTargets).filter((id) => validIds.has(id)));

      checklistEl.innerHTML = renderEligibleTargetChecklistHTML(eligible, menuNormalSelectedTargets, searchInp ? searchInp.value : '');

      if (selectAllBtn) {
        const allSelected = eligible.length > 0 && eligible.every((e) => menuNormalSelectedTargets.has(Number(e.id)));
        selectAllBtn.textContent = allSelected ? '✕ Desmarcar Todos' : `✓ Selecionar Todos (${eligible.length})`;
      }

      checklistEl.querySelectorAll('.target-el-checkbox').forEach((chk) => {
        chk.addEventListener('change', () => {
          const idNum = Number(chk.value);
          if (chk.checked) menuNormalSelectedTargets.add(idNum);
          else menuNormalSelectedTargets.delete(idNum);
          refreshMenuNormalBroadcastChecklist();
          updateSwapButtonsDisabledState();
        });
      });

      updateSwapButtonsDisabledState();
    }

    function updateSwapButtonsDisabledState() {
      const dataTroca = document.getElementById('swapStartDate').value;
      const dataDestroca = document.getElementById('swapEndDate').value;

      if (activeSwapCategory === 'normal') {
        const el1 = Number(document.getElementById('normalEl1').value);
        const shift1 = document.getElementById('normalShiftCode1').value;
        const warnBox = document.getElementById('normalPendingWarningBox');
        const withDestrocaWrap = document.getElementById('normalWithDestrocaFields');
        const broadcastWrap = document.getElementById('normalNoDestrocaBroadcastFields');
        const applyBtn = document.getElementById('btnApplyNormalSwap');

        const isPendingBlocked = Boolean(dataTroca && el1 && hasPendingSwapRequestOnDate(el1, dataTroca));
        if (warnBox) warnBox.classList.toggle('hidden', !isPendingBlocked);

        if (isPendingBlocked) {
          if (withDestrocaWrap) withDestrocaWrap.classList.add('hidden');
          if (broadcastWrap) broadcastWrap.classList.add('hidden');
          applyBtn.disabled = true;
          return;
        }

        if (!dataDestroca) {
          if (withDestrocaWrap) withDestrocaWrap.classList.add('hidden');
          if (broadcastWrap) broadcastWrap.classList.remove('hidden');
          const count = menuNormalSelectedTargets.size;
          applyBtn.textContent = count > 0
            ? `Enviar Notificação de Troca (${count} selecionado${count > 1 ? 's' : ''})`
            : 'Selecione pelo menos 1 Elemento';
          applyBtn.disabled = !(dataTroca && el1 && shift1 && count > 0);
        } else {
          if (withDestrocaWrap) withDestrocaWrap.classList.remove('hidden');
          if (broadcastWrap) broadcastWrap.classList.add('hidden');
          applyBtn.textContent = 'Aplicar Troca Normal no Calendário';
          const el2 = document.getElementById('normalEl2').value;
          const shift2 = document.getElementById('normalShiftCode2').value;
          const isReady = Boolean(
            dataTroca &&
            dataDestroca &&
            el1 &&
            shift1 &&
            el2 &&
            shift2 &&
            String(el1) !== String(el2)
          );
          applyBtn.disabled = !isReady;
        }
      } else {
        const elA = document.getElementById('swapElA').value;
        const elB = document.getElementById('swapElB').value;
        const elC = document.getElementById('swapElC').value;
        const elev = document.getElementById('swap24Elevador').value;
        const hasElev = activeCertasSubType === '2_4' ? Boolean(elev) : true;
        const endEligibleOk = Boolean(dataTroca && dataDestroca && isCertasEndDateEligible(dataTroca, dataDestroca));
        const isReady = Boolean(
          dataTroca &&
          dataDestroca &&
          dataDestroca > dataTroca &&
          endEligibleOk &&
          elA &&
          elB &&
          elC &&
          new Set([elA, elB, elC]).size === 3 &&
          hasElev
        );
        document.getElementById('btnApplyCertasSwap').disabled = !isReady;
      }
    }

    let menuTrocaCalYear = new Date().getFullYear();
    let menuTrocaCalMonth = new Date().getMonth();
    let menuDestrocaCalYear = new Date().getFullYear();
    let menuDestrocaCalMonth = new Date().getMonth();

    function getMenuNormalTargetRequesterId() {
      const selVal = Number(document.getElementById('normalEl1')?.value || 0);
      if (selVal > 0) return selVal;
      if (!isAdmin() && getCurrentUserId()) return getCurrentUserId();
      return Number(appState.preferredElementId || appState.selectedElement || 0);
    }

    function canElementRequestNormalSwapOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      if (!elId || !dateISO) return false;
      if (!isDayEligibleForQuickNormalSwap(elId, dateISO)) return false;
      if (hasPendingSwapRequestOnDate(elId, dateISO)) return false;
      return true;
    }

    function renderMenuTrocaMiniCal() {
      const container = document.getElementById('menuSwapStartMiniCalContainer');
      if (!container || container.classList.contains('hidden')) return;

      const reqId = getMenuNormalTargetRequesterId();
      const reqEl = reqId ? getElementById(reqId) : null;
      const selectedDateISO = document.getElementById('swapStartDate')?.value || '';

      const firstDay = new Date(menuTrocaCalYear, menuTrocaCalMonth, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(menuTrocaCalYear, menuTrocaCalMonth + 1, 0).getDate();

      let cellsHtml = '';
      for (let i = 0; i < startOffset; i++) {
        cellsHtml += `<div class="h-7"></div>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dateISO = `${menuTrocaCalYear}-${String(menuTrocaCalMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const canTroca = reqId ? canElementRequestNormalSwapOnDate(reqId, dateISO) : false;
        const isSelected = selectedDateISO && selectedDateISO === dateISO;

        let cls = 'h-7 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-none transition ';
        if (isSelected) {
          cls += 'bg-sky-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer';
        } else if (canTroca) {
          cls += 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shadow-xs';
        } else {
          cls += 'bg-slate-900/50 text-slate-500 cursor-not-allowed';
        }

        const shifts = canTroca ? getWorkShiftsForElementOnDate(reqId, dateISO) : [];
        const shiftTag = shifts.length > 0 ? getShiftConfig(shifts[0].code).code : '';

        cellsHtml += `
          <button type="button" data-date="${dateISO}" data-can-troca="${canTroca ? '1' : '0'}" class="menu-troca-cal-day ${cls}">
            <span>${d}</span>
            ${shiftTag ? `<span class="text-[8px] font-black opacity-85">${shiftTag}</span>` : ''}
          </button>
        `;
      }

      container.innerHTML = `
        <div class="bg-slate-950/90 border border-emerald-500/40 rounded-xl p-2.5 space-y-1.5">
          <div class="flex items-center justify-between gap-1">
            <button type="button" id="btnMenuTrocaCalPrev" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
            <span class="text-[11px] font-extrabold text-white">
              Data da Troca • ${MONTH_NAMES[menuTrocaCalMonth]} ${menuTrocaCalYear}
              ${reqEl ? ` <span class="text-emerald-300 font-semibold">(${getFirstAndLastName(reqEl.name)})</span>` : ''}
            </span>
            <button type="button" id="btnMenuTrocaCalNext" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
            <div>Seg</div><div>Ter</div><div>Qua</div><div>Qui</div><div>Sex</div><div>Sáb</div><div>Dom</div>
          </div>
          <div class="grid grid-cols-7 gap-1">
            ${cellsHtml}
          </div>
          <div class="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Dias disponíveis p/ pedir troca</span>
            <span>${selectedDateISO ? `Troca: ${formatDatePT(selectedDateISO)}` : 'Toque num dia verde'}</span>
          </div>
        </div>
      `;

      document.getElementById('btnMenuTrocaCalPrev')?.addEventListener('click', () => {
        const prevD = new Date(menuTrocaCalYear, menuTrocaCalMonth - 1, 1);
        menuTrocaCalYear = prevD.getFullYear();
        menuTrocaCalMonth = prevD.getMonth();
        renderMenuTrocaMiniCal();
      });

      document.getElementById('btnMenuTrocaCalNext')?.addEventListener('click', () => {
        const nextD = new Date(menuTrocaCalYear, menuTrocaCalMonth + 1, 1);
        menuTrocaCalYear = nextD.getFullYear();
        menuTrocaCalMonth = nextD.getMonth();
        renderMenuTrocaMiniCal();
      });

      container.querySelectorAll('.menu-troca-cal-day').forEach((dayBtn) => {
        if (dayBtn.dataset.canTroca !== '1') return;
        dayBtn.addEventListener('click', () => {
          const pickedISO = dayBtn.dataset.date;
          const startInp = document.getElementById('swapStartDate');
          if (startInp) {
            startInp.value = pickedISO;
            startInp.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (reqId) {
            const el1Sel = document.getElementById('normalEl1');
            if (el1Sel && Array.from(el1Sel.options).some((o) => Number(o.value) === reqId) && Number(el1Sel.value) !== reqId) {
              el1Sel.value = String(reqId);
              el1Sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
          renderMenuTrocaMiniCal();
        });
      });
    }

    function renderMenuDestrocaMiniCal() {
      const container = document.getElementById('menuSwapEndMiniCalContainer');
      if (!container || container.classList.contains('hidden')) return;

      const dataTroca = document.getElementById('swapStartDate')?.value || '';
      const reqId = getMenuNormalTargetRequesterId();
      const covId = Number(document.getElementById('normalEl2')?.value || 0);
      const selectedDateISO = document.getElementById('swapEndDate')?.value || '';

      const firstDay = new Date(menuDestrocaCalYear, menuDestrocaCalMonth, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(menuDestrocaCalYear, menuDestrocaCalMonth + 1, 0).getDate();

      let cellsHtml = '';
      for (let i = 0; i < startOffset; i++) {
        cellsHtml += `<div class="h-7"></div>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dateISO = `${menuDestrocaCalYear}-${String(menuDestrocaCalMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const reqShiftForCal = document.getElementById('normalShiftCode1')?.value || '';
        const canPay = reqId ? canRequesterPayBackSwapOnDate(reqId, covId, dataTroca, dateISO, reqShiftForCal) : false;
        const isSelected = selectedDateISO && selectedDateISO === dateISO;

        let cls = 'h-7 w-full rounded-md text-[10px] font-semibold flex items-center justify-center transition ';
        if (isSelected) {
          cls += 'bg-sky-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer';
        } else if (canPay) {
          cls += 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shadow-xs';
        } else {
          cls += 'bg-slate-900/50 text-slate-500 cursor-not-allowed';
        }

        cellsHtml += `<button type="button" data-date="${dateISO}" data-can-pay="${canPay ? '1' : '0'}" class="menu-destroca-cal-day ${cls}">${d}</button>`;
      }

      container.innerHTML = `
        <div class="bg-slate-950/90 border border-sky-500/40 rounded-xl p-2.5 space-y-1.5">
          <div class="flex items-center justify-between gap-1">
            <button type="button" id="btnMenuDestrocaCalPrev" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
            <span class="text-[11px] font-extrabold text-white">Data da Destroca • ${MONTH_NAMES[menuDestrocaCalMonth]} ${menuDestrocaCalYear}</span>
            <button type="button" id="btnMenuDestrocaCalNext" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
            <div>Seg</div><div>Ter</div><div>Qua</div><div>Qui</div><div>Sex</div><div>Sáb</div><div>Dom</div>
          </div>
          <div class="grid grid-cols-7 gap-1">
            ${cellsHtml}
          </div>
          <div class="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Dias possíveis p/ pagar troca</span>
            <span>${selectedDateISO ? `Destroca: ${formatDatePT(selectedDateISO)}` : 'Toque num dia verde'}</span>
          </div>
        </div>
      `;

      document.getElementById('btnMenuDestrocaCalPrev')?.addEventListener('click', () => {
        const prevD = new Date(menuDestrocaCalYear, menuDestrocaCalMonth - 1, 1);
        menuDestrocaCalYear = prevD.getFullYear();
        menuDestrocaCalMonth = prevD.getMonth();
        renderMenuDestrocaMiniCal();
      });

      document.getElementById('btnMenuDestrocaCalNext')?.addEventListener('click', () => {
        const nextD = new Date(menuDestrocaCalYear, menuDestrocaCalMonth + 1, 1);
        menuDestrocaCalYear = nextD.getFullYear();
        menuDestrocaCalMonth = nextD.getMonth();
        renderMenuDestrocaMiniCal();
      });

      container.querySelectorAll('.menu-destroca-cal-day').forEach((dayBtn) => {
        if (dayBtn.dataset.canPay !== '1') return;
        dayBtn.addEventListener('click', () => {
          const pickedISO = dayBtn.dataset.date;
          const endInp = document.getElementById('swapEndDate');
          if (endInp) {
            endInp.value = pickedISO;
            endInp.dispatchEvent(new Event('change', { bubbles: true }));
          }
          renderMenuDestrocaMiniCal();
        });
      });
    }

    function clearAllSwapFormFields() {
      document.getElementById('swapStartDate').value = '';
      document.getElementById('swapEndDate').value = '';
      menuNormalSelectedTargets = new Set();
      const sInp = document.getElementById('normalTargetSearchInput');
      if (sInp) sInp.value = '';

      document.getElementById('normalEl1').innerHTML = `<option value="">-- Selecione a Data da Troca --</option>`;
      document.getElementById('normalShiftCode1').innerHTML = `<option value="">-- Selecione o Turno --</option>`;
      document.getElementById('normalEl2').innerHTML = `<option value="">-- Selecione o Elemento 2 --</option>`;
      document.getElementById('normalShiftCode2').innerHTML = `<option value="">-- Selecione o Turno --</option>`;

      ['swapElA', 'swapElB', 'swapElC'].forEach((id) => {
        const sel = document.getElementById(id);
        sel.innerHTML = `<option value="">-- Selecione a Data Inicial --</option>`;
        sel.value = '';
      });

      const elevSel = document.getElementById('swap24Elevador');
      if (elevSel) elevSel.value = '';

      updateSwapButtonsDisabledState();
    }

    function buildRequesterShiftOptionsList(shifts) {
      if (!Array.isArray(shifts) || shifts.length === 0) return [];
      const opts = shifts.map((it) => {
        const cfg = getShiftConfig(it.code);
        return {
          value: it.code,
          label: `${cfg.code}${cfg.hours ? ` — ${cfg.hours}` : ''}`
        };
      });
      if (shifts.length >= 2) {
        const combinedCode = shifts.map((it) => it.code).join('+');
        const combinedLabel = shifts.map((it) => getShiftConfig(it.code).code).join(' + ');
        opts.push({
          value: combinedCode,
          label: `🔄 Os 2 Turnos em simultâneo (${combinedLabel})`
        });
      }
      return opts;
    }

    function updateNormalEl1ShiftsDropdown(preferredCode = '') {
      const dataTroca = document.getElementById('swapStartDate').value;
      const el1Id = Number(document.getElementById('normalEl1').value);
      const shift1Sel = document.getElementById('normalShiftCode1');
      if (!dataTroca || !el1Id) {
        shift1Sel.innerHTML = `<option value="">-- Selecione o Turno --</option>`;
        updateSwapButtonsDisabledState();
        return;
      }
      const shifts = getWorkShiftsForElementOnDate(el1Id, dataTroca);
      const opts = buildRequesterShiftOptionsList(shifts);
      if (opts.length === 0) {
        shift1Sel.innerHTML = `<option value="">Sem turno nesta data</option>`;
        updateSwapButtonsDisabledState();
        return;
      }
      const placeholder = opts.length > 1 ? `<option value="">-- Selecione o Turno --</option>` : '';
      shift1Sel.innerHTML = placeholder + opts.map((opt) =>
        `<option value="${opt.value}">${opt.label}</option>`
      ).join('');
      if (preferredCode && opts.some((o) => o.value === preferredCode)) {
        shift1Sel.value = preferredCode;
      } else if (opts.length === 1) {
        shift1Sel.value = opts[0].value;
      } else {
        shift1Sel.value = '';
      }
      updateSwapButtonsDisabledState();
    }

    function refreshNormalEl2Dropdown(preferredEl2 = '', preferredShift2 = '') {
      const dataTroca = document.getElementById('swapStartDate').value;
      const dataDestroca = document.getElementById('swapEndDate').value;
      const el1Id = Number(document.getElementById('normalEl1').value);
      const shift1Code = document.getElementById('normalShiftCode1').value;
      const el2Sel = document.getElementById('normalEl2');
      const shift2Sel = document.getElementById('normalShiftCode2');

      if (!dataDestroca) {
        refreshMenuNormalBroadcastChecklist();
        return;
      }

      if (!dataTroca) {
        el2Sel.innerHTML = `<option value="">-- Selecione a Data da Troca --</option>`;
        shift2Sel.innerHTML = `<option value="">-- Selecione o Turno --</option>`;
        updateSwapButtonsDisabledState();
        return;
      }

      if (!el1Id || !shift1Code) {
        el2Sel.innerHTML = `<option value="">-- Selecione primeiro o Elemento 1 e o Turno --</option>`;
        shift2Sel.innerHTML = `<option value="">-- Selecione o Turno --</option>`;
        updateSwapButtonsDisabledState();
        return;
      }

      const eligibleEl2 = getEligibleNormalSwapCoveringElements(el1Id, shift1Code, dataTroca, dataDestroca);
      if (eligibleEl2.length === 0) {
        el2Sel.innerHTML = `<option value="">Sem elementos elegíveis pelos critérios</option>`;
        el2Sel.value = '';
        shift2Sel.innerHTML = `<option value="">-- Sem turnos compatíveis --</option>`;
        updateSwapButtonsDisabledState();
        return;
      }

      el2Sel.innerHTML = `<option value="">-- Selecione o Elemento 2 (${eligibleEl2.length}) --</option>` + eligibleEl2.map((el) => {
        const st = getElementDayStatusForNormalSwap(el.id, dataTroca);
        const statusTag = st.isFolga
          ? 'Folga'
          : st.workShifts.map((w) => getShiftConfig(w.code).code).join('+');
        return `<option value="${el.id}">${formatElementShortLabel(el)} (${statusTag})</option>`;
      }).join('');

      el2Sel.value = eligibleEl2.some((el) => String(el.id) === preferredEl2) ? preferredEl2 : '';
      updateNormalEl2ShiftsDropdown(preferredShift2);
    }

    function updateNormalEl2ShiftsDropdown(preferredCode = '') {
      const dataTroca = document.getElementById('swapStartDate').value;
      const dataDestroca = document.getElementById('swapEndDate').value;
      const el1Id = Number(document.getElementById('normalEl1').value);
      const el2Id = Number(document.getElementById('normalEl2').value);
      const shift2Sel = document.getElementById('normalShiftCode2');
      if (!dataDestroca || !el2Id || !el1Id) {
        shift2Sel.innerHTML = `<option value="">-- Selecione o Turno --</option>`;
        updateSwapButtonsDisabledState();
        return;
      }

      const shift1Code = document.getElementById('normalShiftCode1').value;
      const isSameDay = dataTroca && dataDestroca === dataTroca;
      const shiftsDestroca = getEligibleDestrocaShiftsForSwap(el1Id, el2Id, dataTroca, dataDestroca, shift1Code);

      const options = shiftsDestroca.map((it) => {
        const isDouble = Boolean(it.isDouble || String(it.code || '').includes('+'));
        const labelText = isDouble
          ? `🔄 Os 2 Turnos (${formatShiftCodeAndHoursForUser(it.code)})`
          : `${getShiftConfig(it.code).code}${getShiftConfig(it.code).hours ? ` — ${getShiftConfig(it.code).hours}` : ''}`;
        return {
          value: `${it.code}|${isSameDay ? 'TROCA' : 'DESTROCA'}`,
          code: it.code,
          label: labelText
        };
      });

      if (options.length === 0) {
        shift2Sel.innerHTML = `<option value="">Sem turno compatível na Data da Destroca</option>`;
        updateSwapButtonsDisabledState();
        return;
      }

      const placeholder = options.length > 1 ? `<option value="">-- Selecione o Turno --</option>` : '';
      shift2Sel.innerHTML = placeholder + options.map((opt) =>
        `<option value="${opt.value}">${opt.label}</option>`
      ).join('');

      if (preferredCode) {
        const matchExact = options.find((o) => o.value === preferredCode || o.code === preferredCode);
        shift2Sel.value = matchExact ? matchExact.value : (options.length === 1 ? options[0].value : '');
      } else if (options.length === 1) {
        shift2Sel.value = options[0].value;
      } else {
        shift2Sel.value = '';
      }
      updateSwapButtonsDisabledState();
    }

    function refreshNormalSwapSelectors() {
      const dataTroca = document.getElementById('swapStartDate').value;
      const el1Sel = document.getElementById('normalEl1');
      const shift1Sel = document.getElementById('normalShiftCode1');
      const el2Sel = document.getElementById('normalEl2');

      const prevEl1 = el1Sel.value;
      const prevShift1 = shift1Sel.value;
      const prevEl2 = el2Sel.value;
      const prevShift2 = document.getElementById('normalShiftCode2').value;

      if (!dataTroca) {
        el1Sel.innerHTML = `<option value="">-- Selecione a Data da Troca --</option>`;
        shift1Sel.innerHTML = `<option value="">-- Selecione o Turno --</option>`;
        el2Sel.innerHTML = `<option value="">-- Selecione a Data da Troca --</option>`;
        document.getElementById('normalShiftCode2').innerHTML = `<option value="">-- Selecione o Turno --</option>`;
      } else {
        const eligibleEl1 = getAllOrderedElements().filter((el) =>
          isDayEligibleForQuickNormalSwap(el.id, dataTroca) &&
          !hasPendingSwapRequestOnDate(el.id, dataTroca)
        );
        if (eligibleEl1.length === 0) {
          el1Sel.innerHTML = `<option value="">Sem elementos elegíveis (ou já têm pedido pendente)</option>`;
          shift1Sel.innerHTML = `<option value="">-- Selecione o Turno --</option>`;
          el2Sel.innerHTML = `<option value="">-- Sem elementos elegíveis --</option>`;
          document.getElementById('normalShiftCode2').innerHTML = `<option value="">-- Selecione o Turno --</option>`;
        } else {
          el1Sel.innerHTML = `<option value="">-- Selecione o Elemento 1 --</option>` + eligibleEl1.map((el) =>
            `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
          ).join('');
          el1Sel.value = eligibleEl1.some((el) => String(el.id) === prevEl1) ? prevEl1 : '';
          updateNormalEl1ShiftsDropdown(prevShift1);
          refreshNormalEl2Dropdown(prevEl2, prevShift2);
        }
      }

      updateSwapButtonsDisabledState();
    }

    function updateSwapCategoryUI() {
      const btnNorm = document.getElementById('btnCategoryNormal');
      const btnCert = document.getElementById('btnCategoryCertas');
      const panelNorm = document.getElementById('normalSwapsPanel');
      const panelCert = document.getElementById('certasSwapsPanel');
      const panelCertTop = document.getElementById('certasTopOptionsPanel');
      const startLbl = document.getElementById('swapStartDateLabel');
      const endLbl = document.getElementById('swapEndDateLabel');

      clearAllSwapFormFields();

      const btnTrocaCal = document.getElementById('btnToggleMenuTrocaMiniCal');
      const btnDestrocaCal = document.getElementById('btnToggleMenuDestrocaMiniCal');
      const startCalBox = document.getElementById('menuSwapStartMiniCalContainer');
      const endCalBox = document.getElementById('menuSwapEndMiniCalContainer');
      if (startCalBox) startCalBox.classList.add('hidden');
      if (endCalBox) endCalBox.classList.add('hidden');

      if (activeSwapCategory === 'normal') {
        btnNorm.className = 'p-3 rounded-2xl border-2 border-amber-400 bg-amber-500/15 text-left transition';
        btnNorm.querySelector('div').className = 'font-extrabold text-amber-300 text-sm';
        btnCert.className = 'p-3 rounded-2xl border border-slate-700 bg-slate-800/70 text-left transition';
        btnCert.querySelector('div').className = 'font-extrabold text-slate-200 text-sm';
        startLbl.textContent = 'Data da Troca';
        endLbl.innerHTML = 'Data da Destroca <span class="text-slate-400 font-normal">(opcional)</span>';
        if (btnTrocaCal) btnTrocaCal.classList.remove('hidden');
        if (btnDestrocaCal) btnDestrocaCal.classList.remove('hidden');
        panelNorm.classList.remove('hidden');
        panelCert.classList.add('hidden');
        if (panelCertTop) panelCertTop.classList.add('hidden');
        refreshNormalSwapSelectors();
      } else {
        btnCert.className = 'p-3 rounded-2xl border-2 border-amber-400 bg-amber-500/15 text-left transition';
        btnCert.querySelector('div').className = 'font-extrabold text-amber-300 text-sm';
        btnNorm.className = 'p-3 rounded-2xl border border-slate-700 bg-slate-800/70 text-left transition';
        btnNorm.querySelector('div').className = 'font-extrabold text-slate-200 text-sm';
        startLbl.textContent = 'Data Inicial';
        endLbl.textContent = 'Data Fim';
        if (btnTrocaCal) {
          btnTrocaCal.classList.remove('hidden');
          btnTrocaCal.textContent = '📅 Mini-Calendário';
        }
        if (btnDestrocaCal) {
          btnDestrocaCal.classList.remove('hidden');
          btnDestrocaCal.textContent = '📅 Data Final';
        }
        panelCert.classList.remove('hidden');
        if (panelCertTop) panelCertTop.classList.remove('hidden');
        panelNorm.classList.add('hidden');
        updateCertasSubTypeUI();
      }
      renderActiveSwapsList();
      updateSwapButtonsDisabledState();
    }

    function updateCertasSubTypeUI() {
      const btn12 = document.getElementById('btnSubType12');
      const btn24 = document.getElementById('btnSubType24');
      const elevWrap = document.getElementById('elevador24Wrapper');
      const expBox = document.getElementById('swapCertasExplanation');

      if (activeCertasSubType === '1_2') {
        btn12.className = 'p-2.5 rounded-xl border-2 border-amber-400 bg-amber-500/15 text-left transition';
        btn12.querySelector('div').className = 'font-extrabold text-amber-300 text-xs';
        btn24.className = 'p-2.5 rounded-xl border border-slate-700 bg-slate-900 text-left transition';
        btn24.querySelector('div').className = 'font-extrabold text-slate-200 text-xs';
        elevWrap.classList.add('hidden');
        expBox.innerHTML = `<strong>Trocas 1/2 (Ciclo de 6 dias):</strong> Atualiza o calendário substituindo a escala lançada neste intervalo. Não permite sobreposição de datas com outra Troca Certa para os mesmos elementos.`;
      } else {
        btn24.className = 'p-2.5 rounded-xl border-2 border-amber-400 bg-amber-500/15 text-left transition';
        btn24.querySelector('div').className = 'font-extrabold text-amber-300 text-xs';
        btn12.className = 'p-2.5 rounded-xl border border-slate-700 bg-slate-900 text-left transition';
        btn12.querySelector('div').className = 'font-extrabold text-slate-200 text-xs';
        elevWrap.classList.remove('hidden');
        expBox.innerHTML = `<strong>Trocas 2/4 (Ciclo de 6 dias + 7.º dia):</strong> Atualiza o calendário substituindo a escala lançada neste intervalo. Bloqueia datas coincidentes com outras Trocas Certas (Trocas Normais podem sobrepor).`;
      }
      updateSwapButtonsDisabledState();
    }

    function syncSwapsFilterBarUI() {
      const ordered = getHeaderOrderedElements();
      const filterSel = document.getElementById('swapsFilterElementSelect');
      if (filterSel) {
        if (ordered.length === 0) {
          filterSel.innerHTML = `<option value="">Sem elementos</option>`;
          filterSel.disabled = true;
        } else {
          filterSel.disabled = false;
          filterSel.innerHTML = ordered.map((el) =>
            `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
          ).join('');
          if (!swapsFilterElementId || !getElementById(swapsFilterElementId)) {
            swapsFilterElementId = Number(ordered[0].id);
          }
          filterSel.value = String(swapsFilterElementId);
        }
      }

      const btnInd = document.getElementById('btnSwapsFilterIndividual');
      const btnAll = document.getElementById('btnSwapsFilterAll');
      const activeCls = 'px-2.5 py-1 text-[11px] font-bold rounded-md bg-amber-500 text-slate-950 shadow-xs transition';
      const inactiveCls = 'px-2.5 py-1 text-[11px] font-semibold rounded-md text-slate-300 hover:text-white transition';
      if (btnInd) btnInd.className = swapsFilterMode === 'individual' ? activeCls : inactiveCls;
      if (btnAll) btnAll.className = swapsFilterMode === 'all' ? activeCls : inactiveCls;
    }

    let selectedNormalSwapId = null;
    let normalSwapCalYear = null;
    let normalSwapCalMonth = null;

    function openNormalSwapFromCalendarDay(dateISO, preferredRuleId = null) {
      if (isGuest()) return;
      openSwapsModal();
      activeSwapCategory = 'normal';
      updateSwapCategoryUI();
      if (preferredRuleId) {
        focusNormalSwapInCalendar(Number(preferredRuleId));
        return;
      }
      const match = (appState.swapRules || [])
        .filter((r) => r && r.category === 'normal' && isSwapRuleVisibleInCalendar(r) && (r.startDate === dateISO || r.endDate === dateISO))
        .sort((a, b) => Number(b.id) - Number(a.id))[0];
      if (match) {
        focusNormalSwapInCalendar(Number(match.id));
      } else if (dateISO) {
        const d = parseDateISO(dateISO);
        normalSwapCalYear = d.getFullYear();
        normalSwapCalMonth = d.getMonth();
        renderNormalSwapInteractiveView();
      }
    }
    window.openNormalSwapFromCalendarDay = openNormalSwapFromCalendarDay;

    function openSwapsModal() {
      if (appState.elements.length < 2) {
        showToast('Registe pelo menos 2 elementos no menu Elementos para efetuar trocas.');
        openElementsModal();
        return;
      }

      const ordered = getHeaderOrderedElements();
      swapsFilterElementId = ordered[0] ? Number(ordered[0].id) : null;
      swapsFilterMode = 'individual';
      syncSwapsFilterBarUI();

      const elevSel = document.getElementById('swap24Elevador');
      if (elevSel && !elevSel.querySelector('option[value=""]')) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = '-- Selecione o Elevador --';
        elevSel.insertBefore(opt, elevSel.firstChild);
      }

      const btnClearAll = document.getElementById('btnClearAllSwaps');
      if (btnClearAll) btnClearAll.classList.toggle('hidden', !isAdmin());
      updateSwapCategoryUI();
      document.getElementById('swapsModal').classList.remove('hidden');
    }

    function closeSwapsModal() {
      document.getElementById('swapsModal').classList.add('hidden');
    }

    function getNormalSwapShiftsSummary(rule) {
      const c1Raw = String(rule.shiftCode1 || rule.shiftCode || '').split('|')[0].trim();
      const c1Codes = parseShiftCodesList(c1Raw);
      const s1Sigla = c1Codes.length > 0
        ? c1Codes.map((c) => getShiftConfig(c).code).join('+')
        : (c1Raw && c1Raw !== 'AUTO' ? getShiftConfig(c1Raw).code : 'Turno');
      const s1Hours = c1Codes.length === 1 ? (getShiftConfig(c1Codes[0]).hours || '') : '';
      const s1PrimaryCode = c1Codes[0] || c1Raw || 'T1';

      const rawC2 = String(rule.shiftCode2 || '').trim();
      const [c2Clean, c2Src] = rawC2.includes('|')
        ? rawC2.split('|')
        : [rawC2, (rule.startDate && rule.endDate && rule.startDate === rule.endDate ? 'TROCA' : 'DESTROCA')];
      const c2Codes = parseShiftCodesList(c2Clean);
      const s2Sigla = c2Codes.length > 0
        ? c2Codes.map((c) => getShiftConfig(c).code).join('+')
        : (c2Clean && c2Clean !== 'AUTO' ? getShiftConfig(c2Clean).code : '');
      const s2Hours = c2Codes.length === 1 ? (getShiftConfig(c2Codes[0]).hours || '') : '';
      const s2PrimaryCode = c2Codes[0] || c2Clean || '';

      return {
        s1Sigla,
        s1Hours,
        s1PrimaryCode,
        s2Sigla,
        s2Hours,
        s2PrimaryCode,
        isSameDay: Boolean(rule.endDate && (c2Src === 'TROCA' || rule.startDate === rule.endDate))
      };
    }

    function getNormalSwapElementsSummary(rule) {
      const e1 = getElementById(rule.el1);
      const e2 = rule.el2 ? getElementById(rule.el2) : null;
      const acceptedEls = Array.isArray(rule.acceptedBy)
        ? rule.acceptedBy.map((a) => getElementById(a && a.elementId)).filter(Boolean)
        : [];
      const targetEls = Array.isArray(rule.targetIds)
        ? rule.targetIds.map((id) => getElementById(id)).filter(Boolean)
        : [];

      const e1Short = e1 ? formatElementShortLabel(e1) : 'Elemento 1';
      let e2Short = 'A aguardar aceitação';
      if (e2) {
        e2Short = formatElementShortLabel(e2);
      } else if (acceptedEls.length > 0) {
        e2Short = `Aceite por: ${acceptedEls.map((el) => formatElementShortLabel(el)).join(', ')}`;
      } else if (targetEls.length > 1) {
        e2Short = `${targetEls.length} elegíveis (${targetEls.slice(0, 2).map((el) => getFirstAndLastName(el.name)).join(', ')}${targetEls.length > 2 ? '…' : ''})`;
      } else if (targetEls.length === 1) {
        e2Short = formatElementShortLabel(targetEls[0]);
      }

      return { e1, e2, acceptedEls, targetEls, e1Short, e2Short };
    }

    function focusNormalSwapInCalendar(ruleId) {
      const rule = (appState.swapRules || []).find((r) => Number(r.id) === Number(ruleId) && r.category === 'normal');
      if (!rule) return;
      selectedNormalSwapId = Number(rule.id);
      const refISO = rule.startDate || appState.focusedDate || formatDateISO(new Date());
      const d = parseDateISO(refISO);
      normalSwapCalYear = d.getFullYear();
      normalSwapCalMonth = d.getMonth();
      renderActiveSwapsList();
      document.getElementById('normalSwapsInteractiveSection')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderNormalSwapDetailCard(rule) {
      const detailEl = document.getElementById('normalSwapDetailCard');
      if (!detailEl) return;

      if (!rule) {
        detailEl.innerHTML = `
          <div class="bg-slate-950/75 border border-slate-800 rounded-xl px-3 py-2 text-[11px] text-slate-400">
            Clique numa Troca Normal da lista abaixo para visualizar os dias no calendário, os elementos envolvidos e o turno.
          </div>
        `;
        return;
      }

      const shifts = getNormalSwapShiftsSummary(rule);
      const elsInfo = getNormalSwapElementsSummary(rule);
      const cfg1 = getShiftConfig(shifts.s1PrimaryCode);
      const cfg2 = shifts.s2PrimaryCode ? getShiftConfig(shifts.s2PrimaryCode) : null;

      const t0M1 = getUserT1Minus1();
      const visStart = toVisualDestrocaDateForT0Minus1(rule.startDate, rule.shiftCode1 || rule.shiftCode || '');
      const visEnd = rule.endDate ? toVisualDestrocaDateForT0Minus1(rule.endDate, rule.shiftCode2 || '') : '';

      const trocaDateStr = rule.startDate
        ? `${formatDatePT(rule.startDate)}${t0M1 && visStart && visStart !== rule.startDate ? ` (T0-1: ${formatDatePT(visStart)})` : ''}`
        : '—';
      const destrocaDateStr = rule.endDate
        ? `${formatDatePT(rule.endDate)}${t0M1 && visEnd && visEnd !== rule.endDate ? ` (T0-1: ${formatDatePT(visEnd)})` : ''}`
        : 'Sem destroca / por definir';

      const isPending = isSwapRulePending(rule);
      const parts = getSwapParticipants(rule);
      const approvedCount = parts.filter((pid) => rHasApproval(rule, pid)).length;
      const statusBadge = isPending
        ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 border border-orange-400/40">⏳ Por autorizar (${approvedCount}/${parts.length})</span>`
        : `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">✓ Autorizada</span>`;

      detailEl.innerHTML = `
        <div class="bg-slate-950/95 border border-amber-400/50 rounded-xl p-2.5 space-y-2 shadow">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="inline-flex items-center font-extrabold text-[11px] px-2 py-0.5 rounded-md shadow-xs"
                style="background-color:${cfg1.bg};color:${cfg1.text};">
                ${shifts.s1Sigla}${shifts.s1Hours ? ` • ${shifts.s1Hours}` : ''}
              </span>
              ${shifts.s2Sigla && cfg2 ? `
                <span class="text-xs font-extrabold text-amber-300">${shifts.isSameDay ? '+' : '⇄'}</span>
                <span class="inline-flex items-center font-extrabold text-[11px] px-2 py-0.5 rounded-md shadow-xs"
                  style="background-color:${cfg2.bg};color:${cfg2.text};">
                  ${shifts.s2Sigla}${shifts.s2Hours ? ` • ${shifts.s2Hours}` : ''}
                </span>
              ` : ''}
            </div>
            <div class="flex items-center gap-1.5">
              ${statusBadge}
              <button type="button" data-pdf-id="${rule.id}"
                class="btn-detail-open-pdf px-2 py-0.5 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/40 text-sky-200 text-[10px] font-bold transition">
                📄 Folha PDF
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
            <div class="bg-slate-900/90 border border-amber-500/35 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-1">
              <div>
                <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300">Dia da Troca</div>
                <div class="text-white font-extrabold">${trocaDateStr}</div>
              </div>
              ${rule.startDate ? `<button type="button" data-jump-date="${rule.startDate}" class="btn-jump-normal-swap-date px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 text-[10px] font-bold text-amber-200">Ir</button>` : ''}
            </div>
            <div class="bg-slate-900/90 border border-emerald-500/35 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-1">
              <div>
                <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-300">${shifts.isSameDay ? 'Troca no Mesmo Dia (6/7)' : 'Dia da Destroca'}</div>
                <div class="text-white font-extrabold">${destrocaDateStr}</div>
              </div>
              ${rule.endDate && rule.endDate !== rule.startDate ? `<button type="button" data-jump-date="${rule.endDate}" class="btn-jump-normal-swap-date px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-[10px] font-bold text-emerald-200">Ir</button>` : ''}
            </div>
          </div>

          <div class="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 flex flex-wrap items-center gap-1.5">
            <span class="text-slate-400 font-semibold">Elementos envolvidos:</span>
            <strong class="text-white">${elsInfo.e1Short}</strong>
            <span class="text-amber-300 font-extrabold">${shifts.isSameDay ? '→' : '↔'}</span>
            <strong class="text-sky-200">${elsInfo.e2Short}</strong>
          </div>
        </div>
      `;

      detailEl.querySelector('.btn-detail-open-pdf')?.addEventListener('click', () => {
        openSwapPdfModal(Number(rule.id));
      });

      detailEl.querySelectorAll('.btn-jump-normal-swap-date').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetISO = btn.dataset.jumpDate;
          if (!targetISO) return;
          const d = parseDateISO(targetISO);
          normalSwapCalYear = d.getFullYear();
          normalSwapCalMonth = d.getMonth();
          renderNormalSwapCalendar(rule, getFilteredNormalSwapsForCalendar());
        });
      });
    }

    function rHasApproval(rule, pid) {
      return Boolean(rule && rule.approvals && rule.approvals[pid] === true);
    }

    function getFilteredNormalSwapsForCalendar() {
      return (appState.swapRules || []).filter((r) => {
        if (!r || r.category !== 'normal') return false;
        if (r.status === 'rejected') return false;
        if (swapsFilterMode === 'individual' && swapsFilterElementId) {
          const targetId = Number(swapsFilterElementId);
          const inTargets = Array.isArray(r.targetIds) && r.targetIds.map(Number).includes(targetId);
          const inAccepted = Array.isArray(r.acceptedBy) && r.acceptedBy.some((a) => Number(a && a.elementId) === targetId);
          return Number(r.el1) === targetId || Number(r.el2) === targetId || inTargets || inAccepted;
        }
        return true;
      });
    }

    function renderNormalSwapCalendar(selectedRule, normalSwapsPool) {
      const calContainer = document.getElementById('normalSwapCalendarContainer');
      if (!calContainer) return;

      const refISO = (selectedRule && selectedRule.startDate)
        || (normalSwapsPool[0] && normalSwapsPool[0].startDate)
        || appState.focusedDate
        || formatDateISO(new Date());
      const refObj = parseDateISO(refISO);

      if (normalSwapCalYear === null || normalSwapCalMonth === null) {
        normalSwapCalYear = refObj.getFullYear();
        normalSwapCalMonth = refObj.getMonth();
      }

      const year = normalSwapCalYear;
      const monthIndex = normalSwapCalMonth;
      const firstDay = new Date(year, monthIndex, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

      const swapsByDate = new Map();
      (normalSwapsPool || []).forEach((r) => {
        if (r.startDate) {
          if (!swapsByDate.has(r.startDate)) swapsByDate.set(r.startDate, []);
          swapsByDate.get(r.startDate).push(r);
        }
        if (r.endDate && r.endDate !== r.startDate) {
          if (!swapsByDate.has(r.endDate)) swapsByDate.set(r.endDate, []);
          swapsByDate.get(r.endDate).push(r);
        }
      });

      const contextElId = selectedRule
        ? Number(selectedRule.el1 || selectedRule.el2 || 0)
        : Number(swapsFilterElementId || appState.selectedElement || 0);

      let cellsHtml = '';
      for (let i = 0; i < startOffset; i++) {
        cellsHtml += `<div class="h-9"></div>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isTrocaDay = Boolean(selectedRule && selectedRule.startDate === dateISO);
        const isDestrocaDay = Boolean(selectedRule && selectedRule.endDate === dateISO);
        const daySwaps = swapsByDate.get(dateISO) || [];
        const hasAnySwapOnDay = daySwaps.length > 0;

        const dayItems = contextElId ? getDayItemsForElement(contextElId, dateISO) : [];
        const baseShiftTxt = dayItems.map((it) => getShiftConfig(it.code).code).filter(Boolean).join('+') || '—';

        let cls = 'h-9 w-full rounded-md text-[10px] font-semibold flex flex-col items-center justify-center leading-tight px-0.5 transition ';
        let subCls = 'text-slate-400';
        let subText = baseShiftTxt;

        if (isTrocaDay && isDestrocaDay) {
          cls += 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-emerald-400 cursor-pointer shadow';
          subCls = 'text-slate-950';
          subText = 'Troca 6/7';
        } else if (isTrocaDay) {
          const shifts = getNormalSwapShiftsSummary(selectedRule);
          cls += 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer shadow';
          subCls = 'text-slate-950';
          subText = `Troca ${shifts.s1Sigla}`;
        } else if (isDestrocaDay) {
          const shifts = getNormalSwapShiftsSummary(selectedRule);
          cls += 'bg-emerald-500 text-slate-950 font-extrabold ring-2 ring-white cursor-pointer shadow';
          subCls = 'text-emerald-950';
          subText = shifts.s2Sigla ? `Destr. ${shifts.s2Sigla}` : 'Destroca';
        } else if (hasAnySwapOnDay) {
          cls += 'bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-500/45 cursor-pointer';
          subCls = 'text-amber-300';
          subText = daySwaps.length > 1 ? `${daySwaps.length} trocas` : 'Troca';
        } else {
          cls += 'bg-slate-950/65 text-slate-400 border border-slate-800/80 cursor-default';
        }

        const clickRuleAttr = hasAnySwapOnDay ? `data-pick-rule-id="${daySwaps[0].id}"` : '';
        const titleAttr = hasAnySwapOnDay
          ? `${formatDatePT(dateISO)} • ${daySwaps.length} troca(s) normal(is) — clique para selecionar`
          : formatDatePT(dateISO);

        cellsHtml += `
          <button type="button" ${clickRuleAttr} title="${titleAttr}" class="norm-swap-cal-cell ${cls}">
            <span>${d}</span>
            <span class="w-full truncate text-center text-[7.5px] font-black tracking-tight ${subCls}">${subText}</span>
          </button>
        `;
      }

      calContainer.innerHTML = `
        <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-2 space-y-1.5">
          <div class="flex items-center justify-between gap-1">
            <button type="button" id="btnNormSwapCalPrev" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">◀</button>
            <span class="text-[10px] font-extrabold text-white">
              ${MONTH_NAMES[monthIndex]} ${year}
            </span>
            <button type="button" id="btnNormSwapCalNext" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold">▶</button>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
            <div>S</div><div>T</div><div>Q</div><div>Q</div><div>S</div><div>S</div><div>D</div>
          </div>
          <div class="grid grid-cols-7 gap-0.5">
            ${cellsHtml}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-300 pt-0.5">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block"></span> Troca</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Destroca</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-slate-800 border border-amber-500/45 inline-block"></span> Outros dias com troca</span>
          </div>
        </div>
      `;

      document.getElementById('btnNormSwapCalPrev')?.addEventListener('click', () => {
        const prevD = new Date(year, monthIndex - 1, 1);
        normalSwapCalYear = prevD.getFullYear();
        normalSwapCalMonth = prevD.getMonth();
        renderNormalSwapCalendar(selectedRule, normalSwapsPool);
      });

      document.getElementById('btnNormSwapCalNext')?.addEventListener('click', () => {
        const nextD = new Date(year, monthIndex + 1, 1);
        normalSwapCalYear = nextD.getFullYear();
        normalSwapCalMonth = nextD.getMonth();
        renderNormalSwapCalendar(selectedRule, normalSwapsPool);
      });

      calContainer.querySelectorAll('.norm-swap-cal-cell[data-pick-rule-id]').forEach((cellBtn) => {
        cellBtn.addEventListener('click', () => {
          const pickedRuleId = Number(cellBtn.dataset.pickRuleId);
          if (pickedRuleId) {
            focusNormalSwapInCalendar(pickedRuleId);
          }
        });
      });
    }

    function renderNormalSwapInteractiveView(sortedNormalSwaps) {
      const wrap = document.getElementById('normalSwapsInteractiveSection');
      if (!wrap) return;

      if (activeSwapCategory !== 'normal') {
        wrap.classList.add('hidden');
        return;
      }

      wrap.classList.remove('hidden');
      const pool = Array.isArray(sortedNormalSwaps) ? sortedNormalSwaps : getFilteredNormalSwapsForCalendar();

      let selectedRule = pool.find((r) => Number(r.id) === Number(selectedNormalSwapId)) || null;
      if (!selectedRule && pool.length > 0) {
        selectedRule = pool[0];
        selectedNormalSwapId = Number(selectedRule.id);
        const d = parseDateISO(selectedRule.startDate || formatDateISO(new Date()));
        normalSwapCalYear = d.getFullYear();
        normalSwapCalMonth = d.getMonth();
      } else if (!selectedRule) {
        selectedNormalSwapId = null;
      }

      renderNormalSwapDetailCard(selectedRule);
      renderNormalSwapCalendar(selectedRule, pool);
    }

    function renderActiveSwapsList() {
      const list = document.getElementById('activeSwapsList');
      const filteredSwaps = appState.swapRules.filter((r) => {
        if (r.category !== activeSwapCategory) return false;
        if (swapsFilterMode === 'individual' && swapsFilterElementId) {
          const targetId = Number(swapsFilterElementId);
          if (r.category === 'normal') {
            const inTargets = Array.isArray(r.targetIds) && r.targetIds.map(Number).includes(targetId);
            const inAccepted = Array.isArray(r.acceptedBy) && r.acceptedBy.some((a) => Number(a && a.elementId) === targetId);
            return Number(r.el1) === targetId || Number(r.el2) === targetId || inTargets || inAccepted;
          }
          if (r.category === 'certas') {
            return Number(r.elA) === targetId || Number(r.elB) === targetId || Number(r.elC) === targetId;
          }
        }
        return true;
      });

      const sortedSwaps = [...filteredSwaps].sort((a, b) => {
        if (b.startDate !== a.startDate) return b.startDate.localeCompare(a.startDate);
        return Number(b.id) - Number(a.id);
      });

      if (activeSwapCategory === 'normal') {
        renderNormalSwapInteractiveView(sortedSwaps);
      } else {
        document.getElementById('normalSwapsInteractiveSection')?.classList.add('hidden');
      }

      if (sortedSwaps.length === 0) {
        const emptyLabel = swapsFilterMode === 'individual'
          ? (activeSwapCategory === 'normal'
            ? 'Nenhuma Troca Normal aplicada para este elemento.'
            : 'Nenhuma Troca Certa (1/2 ou 2/4) aplicada para este elemento.')
          : (activeSwapCategory === 'normal'
            ? 'Nenhuma Troca Normal aplicada no calendário.'
            : 'Nenhuma Troca Certa (1/2 ou 2/4) aplicada no calendário.');
        list.innerHTML = `<p class="text-xs text-slate-400 bg-slate-800/60 border border-slate-700/70 rounded-xl p-3 text-center">${emptyLabel}</p>`;
        return;
      }

      list.innerHTML = sortedSwaps.map((r) => {
        const isPending = isSwapRulePending(r);
        const parts = getSwapParticipants(r);
        const approvedCount = parts.filter((pid) => r.approvals && r.approvals[pid] === true).length;
        const statusBadge = isPending
          ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-400/40">⏳ Por autorizar (${approvedCount}/${parts.length})</span>`
          : `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">✓ Autorizada</span>`;
        const canDeleteThisSwap = isAdmin() || parts.includes(getCurrentUserId());

        if (r.category === 'normal') {
          const shifts = getNormalSwapShiftsSummary(r);
          const elsInfo = getNormalSwapElementsSummary(r);
          const cfg1 = getShiftConfig(shifts.s1PrimaryCode);
          const cfg2 = shifts.s2PrimaryCode ? getShiftConfig(shifts.s2PrimaryCode) : null;
          const isSelectedCard = Number(selectedNormalSwapId) === Number(r.id);

          let typeLabel = `Troca Normal`;
          let datesHtml = '';
          if (!r.endDate) {
            typeLabel = `Troca Normal • Sem Destroca`;
            datesHtml = `<span class="text-amber-200 font-bold">📅 Troca: ${formatDatePT(r.startDate)}</span> <span class="text-slate-400">• Destroca: Por definir</span>`;
          } else if (shifts.isSameDay) {
            typeLabel = `Troca 6/7 (Mesmo Dia)`;
            datesHtml = `<span class="text-amber-200 font-bold">📅 Data: ${formatDatePT(r.startDate)}</span>`;
          } else {
            datesHtml = `<span class="text-amber-200 font-bold">📅 Troca: ${formatDatePT(r.startDate)}</span> <span class="text-slate-500 mx-1">|</span> <span class="text-emerald-300 font-bold">🔁 Destroca: ${formatDatePT(r.endDate)}</span>`;
          }

          const cardBorder = isSelectedCard
            ? 'border-amber-400 ring-2 ring-amber-400/40 bg-slate-800'
            : (isPending
              ? 'border-orange-400/60 bg-slate-800/85 hover:bg-slate-800'
              : 'border-slate-700 bg-slate-800/85 hover:bg-slate-800 hover:border-amber-400/60');

          return `
            <div data-id="${r.id}" class="swap-rule-card cursor-pointer border ${cardBorder} rounded-2xl p-3 flex items-start justify-between gap-2 text-xs transition shadow-xs">
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="inline-flex items-center font-extrabold text-[11px] px-2 py-0.5 rounded-md shadow-xs"
                    style="background-color:${cfg1.bg};color:${cfg1.text};">${shifts.s1Sigla}</span>
                  ${shifts.s2Sigla && cfg2 ? `
                    <span class="text-[11px] font-extrabold text-amber-300">${shifts.isSameDay ? '+' : '⇄'}</span>
                    <span class="inline-flex items-center font-extrabold text-[11px] px-2 py-0.5 rounded-md shadow-xs"
                      style="background-color:${cfg2.bg};color:${cfg2.text};">${shifts.s2Sigla}</span>
                  ` : ''}
                  <span class="font-extrabold text-white text-xs">${typeLabel}</span>
                  ${statusBadge}
                  ${isSelectedCard ? '<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">👁️ No calendário</span>' : ''}
                </div>

                <div class="text-[11px] text-slate-200 font-semibold flex flex-wrap items-center gap-1">
                  <span class="text-white">${elsInfo.e1Short}</span>
                  <span class="text-amber-300 font-extrabold">${shifts.isSameDay ? '→' : '↔'}</span>
                  <span class="text-sky-200">${elsInfo.e2Short}</span>
                </div>

                <div class="text-[11px] flex flex-wrap items-center justify-between gap-1.5 pt-0.5 border-t border-slate-700/70">
                  <div>${datesHtml}</div>
                  <button type="button" data-id="${r.id}" class="btn-open-swap-pdf text-[10px] font-bold px-2 py-0.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 border border-sky-500/35 transition">
                    📄 Folha PDF
                  </button>
                </div>
              </div>
              ${canDeleteThisSwap ? `<button type="button" data-id="${r.id}" title="Anular / Eliminar Troca" class="btn-del-swap px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 font-bold shrink-0">✕</button>` : ''}
            </div>
          `;
        }

        const eA = getElementById(r.elA);
        const eB = getElementById(r.elB);
        const eC = getElementById(r.elC);
        const title = r.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${r.elevador || '16-00'})`;
        const desc = `A: ${eA ? getFirstAndLastName(eA.name) : 'A'} | B: ${eB ? getFirstAndLastName(eB.name) : 'B'} | C: ${eC ? getFirstAndLastName(eC.name) : 'C'} • ${formatDatePT(r.startDate)} a ${formatDatePT(r.endDate)}`;

        return `
          <div data-id="${r.id}" class="swap-rule-card cursor-pointer bg-slate-800 hover:bg-slate-700/80 border ${isPending ? 'border-orange-400/60' : 'border-slate-700'} hover:border-amber-400/60 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs transition">
            <div class="min-w-0 flex-1">
              <div class="font-bold text-amber-300 flex flex-wrap items-center gap-1.5">
                <span>${title}</span>
                ${statusBadge}
                <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">📄 Folha PDF</span>
              </div>
              <div class="text-slate-300 text-[11px] mt-0.5">${desc}</div>
            </div>
            ${canDeleteThisSwap ? `<button type="button" data-id="${r.id}" class="btn-del-swap px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 font-bold shrink-0">✕</button>` : ''}
          </div>
        `;
      }).join('');

      list.querySelectorAll('.btn-open-swap-pdf').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          openSwapPdfModal(Number(btn.dataset.id));
        });
      });

      list.querySelectorAll('.swap-rule-card').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.btn-del-swap') || e.target.closest('.btn-open-swap-pdf')) return;
          const id = Number(card.dataset.id);
          if (activeSwapCategory === 'normal') {
            focusNormalSwapInCalendar(id);
          } else {
            openSwapPdfModal(id);
          }
        });
      });

      list.querySelectorAll('.btn-del-swap').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = Number(btn.dataset.id);
          const rule = appState.swapRules.find((r) => Number(r.id) === id);
          if (!rule) return;

          let tipoLabel = '';
          let elementosTexto = '';
          let datasTexto = '';

          if (rule.category === 'normal') {
            const e1 = getElementById(rule.el1);
            const e2 = getElementById(rule.el2);
            const lbl1 = e1 ? formatElementShortLabel(e1) : 'Elemento 1';
            const lbl2 = e2 ? formatElementShortLabel(e2) : 'Elemento 2';
            const rawC2 = String(rule.shiftCode2 || rule.shiftCode || '');
            const [, c2Src] = rawC2.includes('|')
              ? rawC2.split('|')
              : [rawC2, (rule.startDate === rule.endDate ? 'TROCA' : 'DESTROCA')];
            const isSameDay = c2Src === 'TROCA' || rule.startDate === rule.endDate;
            tipoLabel = isSameDay ? 'Troca Normal (6/7)' : 'Troca Normal';
            elementosTexto = `${lbl1} ↔ ${lbl2}`;
            datasTexto =
              `• Data Início (Troca): ${formatDatePT(rule.startDate)}
` +
              `• Data Fim (Destroca): ${formatDatePT(rule.endDate)}`;
          } else {
            const eA = getElementById(rule.elA);
            const eB = getElementById(rule.elB);
            const eC = getElementById(rule.elC);
            const lblA = eA ? formatElementShortLabel(eA) : 'A';
            const lblB = eB ? formatElementShortLabel(eB) : 'B';
            const lblC = eC ? formatElementShortLabel(eC) : 'C';
            tipoLabel = rule.subType === '1_2'
              ? 'Troca Certa 1/2'
              : `Troca Certa 2/4 (${rule.elevador || '16-00'})`;
            elementosTexto = `A: ${lblA}
  B: ${lblB}
  C: ${lblC}`;
            datasTexto =
              `• Data Início: ${formatDatePT(rule.startDate)}
` +
              `• Data Fim: ${formatDatePT(rule.endDate)}`;
          }

          const confirmMsg =
            `Tem a certeza que pretende anular/eliminar esta Troca (${tipoLabel})?
` +
            `Esta ação irá REVERTER a escala dos elementos envolvidos.

` +
            `${datasTexto}
` +
            `• Elementos: ${elementosTexto}`;

          if (isAdmin() && typeof executeAdminSwapDeletionWithPrompt === 'function') {
            executeAdminSwapDeletionWithPrompt(rule, () => {
              renderActiveSwapsList();
              if (activeSwapCategory === 'normal') refreshNormalSwapSelectors();
            });
            return;
          }

          const actingUid = getCurrentUserId();
          const directDelAllowed = typeof canDeleteSwapDirectlyWithoutConsent === 'function'
            ? canDeleteSwapDirectlyWithoutConsent(rule, actingUid)
            : !hasAnyAcceptedResponseInSwap(rule);

          if (!directDelAllowed) {
            const reqEl = getElementById(actingUid);
            const reqName = reqEl ? getFirstAndLastName(reqEl.name) : 'O elemento';
            const cancelConfirmMsg =
              `Esta troca já tem aceitação.

` +
              `Será enviada uma notificação a informar que ${reqName} pretende anular a troca (${tipoLabel}) e a perguntar se aceita. A troca só será apagada e a escala revertida após a concordância.`;
            openConfirmDialog('Solicitar Anulação de Troca', cancelConfirmMsg, () => {
              const res = initiateOrAgreeSwapCancellation(rule, actingUid);
              saveState();
              if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
              if (typeof dispatchImmediateSwapEmailNotification === 'function') {
                dispatchImmediateSwapEmailNotification(rule, 'cancellation_request', res.pendingForIds || []);
              }
              renderActiveSwapsList();
              renderActiveView();
              showToast('Pedido de anulação enviado. Aguarda concordância para apagar.');
            });
            return;
          }

          openConfirmDialog('Eliminar Troca', confirmMsg, () => {
            const ruleSnapshot = JSON.parse(JSON.stringify(rule));
            if (typeof window.recordDeletedEntity === 'function') {
              window.recordDeletedEntity('swap', id);
            }
            appState.swapRules = appState.swapRules.filter((r) => Number(r.id) !== id);
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
            if (typeof dispatchImmediateSwapEmailNotification === 'function') {
              dispatchImmediateSwapEmailNotification(ruleSnapshot, 'cancelled');
            }
            renderActiveSwapsList();
            renderActiveView();
            if (activeSwapCategory === 'normal') refreshNormalSwapSelectors();
            showToast('Troca removida.');
          });
        });
      });
    }

    function showSwapAbsenceConflictDialog(conflicts) {
      const lines = conflicts.map((c) => {
        const estadoTexto = c.code === 'FLT'
          ? 'de Falta (FLT)'
          : (c.code === 'FER' ? 'em Férias (FER)' : 'de Folga (F)');
        const origemTexto = c.isManual ? ' (alteração manual no calendário)' : '';
        const periodoTexto = c.startDate === c.endDate
          ? `no dia ${formatDatePT(c.startDate)}`
          : `de ${formatDatePT(c.startDate)} a ${formatDatePT(c.endDate)}`;
        return `• O Elemento ${c.elementName} encontra-se ${estadoTexto}${origemTexto} ${periodoTexto} (coincide com ${c.context}).`;
      }).join('\n');

      openChoiceDialog({
        title: 'Datas Coincidentes com Férias, Falta ou Folga',
        text: `Não é possível aplicar a troca porque existem datas coincidentes:\n\n${lines}\n\nA troca terá de adequar as datas, uma vez que o Elemento encontra-se de Falta, em Férias ou de Folga.`,
        buttons: [
          {
            label: 'Entendido, Adequar Datas',
            className: 'flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs'
          }
        ]
      });
    }

    function applyNormalSwapRule() {
      const startDate = document.getElementById('swapStartDate').value;
      const endDate = document.getElementById('swapEndDate').value;
      const el1 = Number(document.getElementById('normalEl1').value);
      const shiftCode1 = document.getElementById('normalShiftCode1').value;

      if (!startDate) {
        showToast('Selecione a Data da Troca.');
        return;
      }
      if (!el1 || !shiftCode1) {
        showToast('Selecione o Elemento 1 e o respetivo turno na Data da Troca.');
        return;
      }
      if (hasPendingSwapRequestOnDate(el1, startDate)) {
        showToast('Este elemento já tem um pedido de troca pendente neste dia.');
        return;
      }
      if (!isAdmin() && Number(el1) !== getCurrentUserId()) {
        showToast('Só pode registar pedidos de troca em que esteja envolvido.');
        return;
      }

      if (!endDate) {
        const targetIds = Array.from(menuNormalSelectedTargets).filter((tid) =>
          canElementCoverShiftOnDate(tid, shiftCode1, startDate)
        );
        if (targetIds.length === 0) {
          showToast('Selecione pelo menos 1 elemento elegível para enviar notificação.');
          return;
        }
        const {
          approvals,
          status: bStatus,
          notifiedIds
        } = buildSwapApprovalsAndStatus([el1, ...targetIds], getCurrentUserId() || el1);
        const singleNoEmailApproved = targetIds.length === 1 && bStatus === 'approved';

        const createdRule = {
          id: Date.now() + Math.floor(Math.random() * 1000),
          category: 'normal',
          isBroadcast: !singleNoEmailApproved,
          startDate,
          endDate: '',
          el1,
          el2: targetIds.length === 1 ? targetIds[0] : null,
          targetIds,
          originalTargetIds: [...targetIds],
          shiftCode1,
          shiftCode2: '',
          shiftCode: shiftCode1,
          status: singleNoEmailApproved ? 'approved' : 'pending',
          requestedBy: getCurrentUserId() || el1,
          approvals,
          noEmailAutoApproved: notifiedIds.length === 0
        };
        appState.swapRules.push(createdRule);

        saveState();
        updateNotificationsBadge(false);
        renderActiveSwapsList();
        renderActiveView();
        clearAllSwapFormFields();
        showToast(singleNoEmailApproved
          ? 'Troca Normal autorizada automaticamente (elemento sem email registado)!'
          : `Notificação de troca enviada para ${notifiedIds.length} elemento(s) elegível(eis)!`);
        if (typeof dispatchImmediateSwapEmailNotification === 'function') {
          dispatchImmediateSwapEmailNotification(createdRule);
        }
        return;
      }

      const el2 = Number(document.getElementById('normalEl2').value);
      const shiftCode2 = document.getElementById('normalShiftCode2').value;

      if (!el2 || !shiftCode2) {
        showToast('Selecione o Elemento 2 e o Turno a Trocar.');
        return;
      }
      if (el1 === el2) {
        showToast('Escolha dois elementos diferentes.');
        return;
      }

      const absenceConflicts = [];
      const checkDates = startDate === endDate
        ? [{ date: startDate, label: `Data da Troca (${formatDatePT(startDate)})` }]
        : [
            { date: startDate, label: `Data da Troca (${formatDatePT(startDate)})` },
            { date: endDate, label: `Data da Destroca (${formatDatePT(endDate)})` }
          ];

      for (const elId of [el1, el2]) {
        const elObj = getElementById(elId);
        const elName = elObj ? formatElementShortLabel(elObj) : 'Elemento';
        for (const item of checkDates) {
          const abs = getAbsenceScheduleOnDate(elId, item.date);
          if (abs) {
            absenceConflicts.push({
              elementName: elName,
              code: abs.code,
              startDate: abs.startDate,
              endDate: abs.endDate,
              isManual: Boolean(abs.isManual),
              context: item.label
            });
          }
        }
      }

      if (absenceConflicts.length > 0) {
        showSwapAbsenceConflictDialog(absenceConflicts);
        return;
      }

      if (!canElementCoverShiftOnDate(el2, shiftCode1, startDate)) {
        showToast('O Elemento 2 não cumpre os critérios de compatibilidade na Data da Troca.');
        return;
      }

      const [turnoEl2Check] = String(shiftCode2).split('|');
      if (startDate !== endDate && !canElementCoverShiftOnDate(el1, turnoEl2Check, endDate)) {
        showToast('O Elemento 1 não cumpre os critérios de compatibilidade na Data da Destroca.');
        return;
      }

      if (!isAdmin()) {
        const uid = getCurrentUserId();
        if (Number(el1) !== uid && Number(el2) !== uid) {
          showToast('Só pode registar trocas em que esteja envolvido.');
          return;
        }
      }

      const {
        approvals: normApprovals,
        status: normStatus,
        notifiedIds: normNotifiedIds
      } = buildSwapApprovalsAndStatus([el1, el2], getCurrentUserId() || el1);

      const createdRule = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        category: 'normal',
        startDate,
        endDate,
        el1,
        el2,
        shiftCode1,
        shiftCode2,
        shiftCode: shiftCode1,
        status: normStatus,
        requestedBy: getCurrentUserId(),
        approvals: normApprovals,
        noEmailAutoApproved: normNotifiedIds.length === 0
      };
      appState.swapRules.push(createdRule);

      saveState();
      updateNotificationsBadge(false);
      renderActiveSwapsList();
      renderActiveView();
      clearAllSwapFormFields();
      showToast(normStatus === 'pending'
        ? 'Pedido de Troca Normal enviado! Aguarda confirmação do outro elemento (ative "+ Pend." para ver no calendário).'
        : (!elementHasEmail(el2) && !isAdmin()
          ? 'Troca Normal autorizada automaticamente (elemento sem email registado)!'
          : 'Troca Normal aplicada (prioritária sobre escala e trocas certas)!'));
      if (typeof dispatchImmediateSwapEmailNotification === 'function') {
        dispatchImmediateSwapEmailNotification(createdRule);
      }
    }

    function applyCertasSwapRule() {
      if (appState.elements.length < 3) {
        showToast('As Trocas Certas (1/2 e 2/4) requerem 3 elementos registados (A, B e C).');
        return;
      }

      const startDate = document.getElementById('swapStartDate').value;
      const endDate = document.getElementById('swapEndDate').value;
      const elA = Number(document.getElementById('swapElA').value);
      const elB = Number(document.getElementById('swapElB').value);
      const elC = Number(document.getElementById('swapElC').value);
      const elevador = document.getElementById('swap24Elevador').value;

      if (!startDate || !endDate) {
        showToast('Selecione Data Inicial e Data Fim.');
        return;
      }
      if (endDate <= startDate) {
        showToast('A Data Final deve ser um dia posterior à Data Inicial.');
        return;
      }
      if (!isCertasEndDateEligible(startDate, endDate)) {
        showToast('Escolha apenas um dia verde elegível no Mini-Calendário para a Data Final.');
        return;
      }
      if (!elA || !elB || !elC || new Set([elA, elB, elC]).size < 3) {
        showToast('Selecione 3 elementos diferentes para A, B e C.');
        return;
      }
      if (!isAdmin() && ![elA, elB, elC].includes(getCurrentUserId())) {
        showToast('Só pode registar Trocas Certas em que esteja envolvido.');
        return;
      }
      if (activeCertasSubType === '2_4' && !elevador) {
        showToast('Selecione o Elevador de Turnos.');
        return;
      }

      const slotChecks = [
        { slot: 'A', elId: elA, label: 'Elemento A' },
        { slot: 'B', elId: elB, label: 'Elemento B' },
        { slot: 'C', elId: elC, label: 'Elemento C' }
      ];

      const absenceConflicts = [];
      for (const chk of slotChecks) {
        const elObj = getElementById(chk.elId);
        const elName = elObj ? formatElementShortLabel(elObj) : chk.label;
        const absInRange = findAbsenceScheduleInRange(chk.elId, startDate, endDate);
        if (absInRange) {
          absenceConflicts.push({
            elementName: `${chk.label} (${elName})`,
            code: absInRange.code,
            startDate: absInRange.startDate,
            endDate: absInRange.endDate,
            isManual: Boolean(absInRange.isManual),
            context: `período ${formatDatePT(startDate)} a ${formatDatePT(endDate)}`
          });
        }
      }

      if (absenceConflicts.length > 0) {
        showSwapAbsenceConflictDialog(absenceConflicts);
        return;
      }

      for (const chk of slotChecks) {
        const elObj = getElementById(chk.elId);
        const elName = elObj ? getFirstAndLastName(elObj.name) : chk.label;
        if (!hasLaunchedScheduleCoveringDate(chk.elId, startDate)) {
          showToast(`${chk.label} (${elName}) não tem escala lançada em ${formatDatePT(startDate)}.`);
          return;
        }
        const reqShift = getCertasRequiredShiftForSlot(chk.slot);
        const shiftOnStart = getLaunchedShiftCodeOnDate(chk.elId, startDate);
        if (reqShift && shiftOnStart !== reqShift) {
          showToast(`${chk.label} (${elName}) tem de ter o turno ${reqShift} em ${formatDatePT(startDate)} (atual: ${shiftOnStart || 'sem turno'}).`);
          return;
        }
      }

      const newParticipants = new Set([elA, elB, elC]);
      const conflictRule = appState.swapRules.find((existing) => {
        if (existing.category !== 'certas') return false;
        if (!rangesOverlap(startDate, endDate, existing.startDate, existing.endDate)) return false;
        const existingParticipants = [Number(existing.elA), Number(existing.elB), Number(existing.elC)];
        return existingParticipants.some((id) => newParticipants.has(id));
      });

      if (conflictRule) {
        const tipo = conflictRule.subType === '1_2' ? 'Troca Certa 1/2' : 'Troca Certa 2/4';
        showToast(`Duplicação bloqueada: já existe ${tipo} (${formatDatePT(conflictRule.startDate)} a ${formatDatePT(conflictRule.endDate)}) para um dos elementos selecionados.`);
        return;
      }

      const { conflicts: normalConflicts, compatible: normalCompatible } = inspectNormalSwapsAgainstCertasRange(
        startDate,
        endDate,
        newParticipants,
        activeCertasSubType,
        elevador
      );

      if (normalConflicts.length > 0) {
        const resumoConflitos = normalConflicts.map((c) =>
          `• ${formatDatePT(c.dateISO)} (${c.kind} ${c.shiftsStr}) — ${c.elementsStr}`
        ).join('\n');
        const tipoCertasRegra = activeCertasSubType === '1_2'
          ? 'Trocas Certas 1/2 (só admitem Trocas Normais de T0 ou T1)'
          : 'Trocas Certas 2/4 (só admitem Trocas Normais de T1 ou T2)';
        showToast(`Troca Certa bloqueada: ${tipoCertasRegra}. Conflito em:\n${resumoConflitos}`);
        return;
      }

      const {
        approvals: certasApprovals,
        status: certasStatus,
        notifiedIds: certasNotifiedIds
      } = buildSwapApprovalsAndStatus([elA, elB, elC], getCurrentUserId());

      const createdCertasRule = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        category: 'certas',
        subType: activeCertasSubType,
        elevador,
        startDate,
        endDate,
        elA,
        elB,
        elC,
        status: certasStatus,
        requestedBy: getCurrentUserId(),
        approvals: certasApprovals,
        certasAcceptances: [],
        certasShiftsSummary: typeof buildCertasShiftsSummaryList === 'function'
          ? buildCertasShiftsSummaryList({ category: 'certas', subType: activeCertasSubType, elevador, elA, elB, elC })
          : [],
        certasFinalNotifications: (certasStatus === 'approved' && certasNotifiedIds.length > 0)
          ? [elA, elB, elC].filter((pid) => elementHasEmail(pid)).map((pid) => ({ recipientId: Number(pid), createdAt: new Date().toISOString(), dismissed: false }))
          : [],
        noEmailAutoApproved: certasNotifiedIds.length === 0
      };
      appState.swapRules.push(createdCertasRule);

      saveState();
      updateNotificationsBadge(false);
      renderActiveSwapsList();
      renderActiveView();
      clearAllSwapFormFields();
      if (typeof dispatchImmediateSwapEmailNotification === 'function') {
        dispatchImmediateSwapEmailNotification(createdCertasRule);
      }
      const tipoCertasLbl = activeCertasSubType === '1_2' ? '1/2' : '2/4';
      const baseMsg = certasStatus === 'pending'
        ? (certasNotifiedIds.length === 1
          ? `Pedido de Trocas ${tipoCertasLbl} enviado apenas para ${getFirstAndLastName(getElementById(certasNotifiedIds[0])?.name || '')}!`
          : `Pedido de Trocas ${tipoCertasLbl} enviado! Aguarda confirmação dos restantes elementos.`)
        : `Rotação Trocas ${tipoCertasLbl} autorizada e aplicada ao calendário!`;

      if (normalCompatible.length > 0) {
        const avisoNormals = normalCompatible.map((item) =>
          `${formatDatePT(item.dateISO)} (${item.kind} ${item.shiftsStr} — ${item.elementsStr})`
        ).join('; ');
        showToast(`${baseMsg} Nota: existem Trocas Normais compatíveis lançadas entre ${formatDatePT(startDate)} e ${formatDatePT(endDate)}: ${avisoNormals}.`);
      } else {
        showToast(baseMsg);
      }
    }

    /* ==================== MODAL PERSONALIZAR CORES E SIGLAS (INDIVIDUAL) ==================== */

    function removeShiftFromCalendarAndState(key) {
      if (CORE_SHIFT_KEYS.includes(key)) {
        showToast('Os turnos base não podem ser apagados.');
        return;
      }

      let removedManualCount = 0;
      const uid = getCurrentUserId();

      if (appState.manualOverrides && typeof appState.manualOverrides === 'object') {
        Object.keys(appState.manualOverrides).forEach((manualKey) => {
          if (uid && !manualKey.endsWith(`|${uid}`)) return;
          const arr = appState.manualOverrides[manualKey];
          if (!Array.isArray(arr)) return;
          const filtered = arr.filter((it) => it && it.code !== key);
          if (filtered.length !== arr.length) {
            removedManualCount += (arr.length - filtered.length);
            appState.manualOverrides[manualKey] = filtered;
          }
        });
      }

      const userShifts = getUserShifts();
      delete userShifts[key];

      saveState();
      syncControlsUI();
      renderActiveView();
      openCustomizeModal();

      if (removedManualCount > 0) {
        showToast(`Turno personalizado apagado e retirado do seu calendário (${removedManualCount} ocorrência(s)).`);
      } else {
        showToast('Turno personalizado apagado.');
      }
    }

    function openCustomizeModal() {
      const body = document.getElementById('customizeModalBody');
      const allKeys = getAllShiftKeys();
      const canCreate = canCreateCustomShifts();

      const existingRowsHtml = allKeys.map((key) => {
        const cfg = getShiftConfig(key);
        const isCore = CORE_SHIFT_KEYS.includes(key);
        const safeLabel = String(cfg.label || '').replace(/"/g, '&quot;');
        const safeHours = String(cfg.hours || '').replace(/"/g, '&quot;');
        const safeCode = String(cfg.code || '').replace(/"/g, '&quot;');

        return `
          <div class="shift-row-card bg-slate-800/80 border border-slate-700 rounded-2xl p-3 space-y-2.5" data-key="${key}">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="shift-preview-badge inline-flex items-center justify-center font-extrabold rounded-md text-xs px-2.5 py-1 shrink-0"
                  style="background-color:${cfg.bg};color:${cfg.text};">${cfg.code}</span>
                <span class="text-[11px] font-bold uppercase tracking-wider ${isCore ? 'text-slate-400' : 'text-emerald-300'} truncate">
                  ${isCore ? `Turno Base (${key}) — Protegido` : 'Turno Personalizado (Pessoal)'}
                </span>
              </div>
              ${isCore ? '' : `
                <button type="button" data-key="${key}" title="Apagar turno personalizado"
                  class="btn-delete-shift-type px-2.5 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-800/60 text-rose-300 font-bold text-xs shrink-0 transition">
                  🗑️ Apagar
                </button>
              `}
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label class="block text-[10px] font-semibold text-slate-400 mb-1">Nome do Turno ${isCore ? '(Fixo)' : ''}</label>
                <input type="text" data-key="${key}" value="${safeLabel}" ${isCore ? 'readonly disabled' : ''} placeholder="Ex.: Reforço"
                  class="shift-label-input w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${isCore ? 'text-slate-400 opacity-70 cursor-not-allowed' : 'text-white'}" />
              </div>
              <div>
                <label class="block text-[10px] font-semibold text-slate-400 mb-1">Horário ${isCore ? '(Fixo)' : ''}</label>
                <input type="text" data-key="${key}" value="${safeHours}" ${isCore ? 'readonly disabled' : ''} placeholder="Ex.: 08:00 - 16:00"
                  class="shift-hours-input w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${isCore ? 'text-slate-400 opacity-70 cursor-not-allowed' : 'text-white'}" />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <label class="flex items-center gap-1.5 text-xs text-slate-300">
                <span>Sigla:</span>
                <input type="text" maxlength="6" data-key="${key}" value="${safeCode}"
                  class="shift-code-input w-16 bg-slate-900 border border-slate-700 rounded-xl px-2 py-1 text-center font-extrabold text-white" />
              </label>

              <div class="flex items-center gap-3">
                <label class="flex items-center gap-1.5 text-xs text-slate-300">
                  <span>Fundo:</span>
                  <input type="color" data-key="${key}" value="${cfg.bg}"
                    class="shift-bg-input w-8 h-8 rounded-lg bg-transparent border border-slate-600 cursor-pointer" />
                </label>
                <label class="flex items-center gap-1.5 text-xs text-slate-300">
                  <span>Texto:</span>
                  <input type="color" data-key="${key}" value="${cfg.text}"
                    class="shift-text-input w-8 h-8 rounded-lg bg-transparent border border-slate-600 cursor-pointer" />
                </label>
              </div>
            </div>
          </div>
        `;
      }).join('');

      const curAppBg = getUserAppBgColor();

      const createShiftSectionHtml = canCreate ? `
        <div class="bg-slate-800/80 border border-emerald-500/40 rounded-2xl p-3.5 space-y-2.5">
          <h4 class="font-bold text-emerald-300 text-xs uppercase tracking-wider">+ Criar Novo Turno (Pessoal)</h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] font-semibold text-slate-300 mb-1">Nome do Turno *</label>
              <input id="newShiftLabelInput" type="text" placeholder="Ex.: Reforço / Diligência" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 text-xs" />
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-slate-300 mb-1">Horário (opcional)</label>
              <input id="newShiftHoursInput" type="text" placeholder="Ex.: 09:00 - 17:00" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 text-xs" />
            </div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label class="flex items-center gap-1.5 text-xs text-slate-300">
              <span>Sigla *:</span>
              <input id="newShiftCodeInput" type="text" maxlength="6" placeholder="Ex.: REF" class="w-20 bg-slate-900 border border-slate-700 rounded-xl px-2 py-1 text-center font-extrabold text-white uppercase" />
            </label>
            <div class="flex items-center gap-3">
              <label class="flex items-center gap-1 text-xs text-slate-300">
                <span>Fundo:</span>
                <input id="newShiftBgInput" type="color" value="#6d28d9" class="w-8 h-8 rounded-lg bg-transparent border border-slate-600 cursor-pointer" />
              </label>
              <label class="flex items-center gap-1 text-xs text-slate-300">
                <span>Texto:</span>
                <input id="newShiftTextInput" type="color" value="#ffffff" class="w-8 h-8 rounded-lg bg-transparent border border-slate-600 cursor-pointer" />
              </label>
            </div>
            <button id="btnAddNewShiftType" type="button" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shadow transition">
              + Adicionar Turno
            </button>
          </div>
        </div>
      ` : '';

      body.innerHTML = `
        <div class="bg-slate-800/80 border border-sky-500/40 rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h4 class="font-bold text-sky-300 text-xs uppercase tracking-wider">Cor de Fundo da Aplicação</h4>
              <p class="text-[11px] text-slate-400">Padrão: Branco. Definição individual para a sua conta.</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" id="btnResetAppBgWhite" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-slate-200">
                Branco
              </button>
              <input type="color" id="appBgColorInput" value="${curAppBg}"
                class="w-9 h-9 rounded-xl bg-transparent border border-slate-600 cursor-pointer" />
            </div>
          </div>
        </div>

        ${createShiftSectionHtml}

        <div class="space-y-2.5">
          <h4 class="font-bold text-slate-300 text-xs uppercase tracking-wider">Turnos Existentes (Personalização Individual)</h4>
          ${existingRowsHtml}
        </div>
      `;

      const appBgInp = document.getElementById('appBgColorInput');
      if (appBgInp) {
        appBgInp.addEventListener('input', () => {
          applyAppBackgroundColor(appBgInp.value);
        });
      }
      const btnResetBg = document.getElementById('btnResetAppBgWhite');
      if (btnResetBg && appBgInp) {
        btnResetBg.addEventListener('click', () => {
          appBgInp.value = '#ffffff';
          applyAppBackgroundColor('#ffffff');
        });
      }

      body.querySelectorAll('.shift-row-card').forEach((card) => {
        const preview = card.querySelector('.shift-preview-badge');
        const codeInp = card.querySelector('.shift-code-input');
        const bgInp = card.querySelector('.shift-bg-input');
        const txtInp = card.querySelector('.shift-text-input');
        const syncPreview = () => {
          if (!preview) return;
          preview.textContent = (codeInp.value.trim() || card.dataset.key).toUpperCase();
          preview.style.backgroundColor = bgInp.value;
          preview.style.color = txtInp.value;
        };
        codeInp.addEventListener('input', syncPreview);
        bgInp.addEventListener('input', syncPreview);
        txtInp.addEventListener('input', syncPreview);
      });

      const btnAdd = document.getElementById('btnAddNewShiftType');
      if (btnAdd) {
        btnAdd.addEventListener('click', () => {
          if (!canCreateCustomShifts()) return;
          const label = document.getElementById('newShiftLabelInput').value.trim();
          const hours = document.getElementById('newShiftHoursInput').value.trim();
          const code = document.getElementById('newShiftCodeInput').value.trim().toUpperCase();
          const bg = document.getElementById('newShiftBgInput').value;
          const text = document.getElementById('newShiftTextInput').value;

          if (!label || !code) {
            showToast('Preencha o Nome e a Sigla do novo turno.');
            return;
          }

          const userShifts = getUserShifts();
          const existingKey = getAllShiftKeys().find(
            (k) => k.toUpperCase() === code || (userShifts[k] && userShifts[k].code.toUpperCase() === code)
          );
          if (existingKey) {
            showToast(`Já existe um turno com a sigla "${code}".`);
            return;
          }

          userShifts[code] = {
            code,
            label,
            hours,
            bg,
            text
          };
          saveState();
          syncControlsUI();
          openCustomizeModal();
          showToast(`Turno pessoal "${code}" (${label}) criado!`);
        });
      }

      body.querySelectorAll('.btn-delete-shift-type').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.key;
          if (CORE_SHIFT_KEYS.includes(key)) return;
          const cfg = getShiftConfig(key);
          openConfirmDialog(
            'Apagar Turno Personalizado',
            `Deseja mesmo apagar o seu turno "${cfg.code}" (${cfg.label})? Este turno será também retirado do seu calendário onde tiver sido aplicado.`,
            () => {
              removeShiftFromCalendarAndState(key);
            }
          );
        });
      });

      document.getElementById('customizeModal').classList.remove('hidden');
    }

    function closeCustomizeModal() {
      applyAppBackgroundColor(getUserAppBgColor());
      document.getElementById('customizeModal').classList.add('hidden');
    }

    function saveShiftColors() {
      const body = document.getElementById('customizeModalBody');
      const prefs = getCurrentUserPrefs();
      const appBgInp = document.getElementById('appBgColorInput');
      if (appBgInp && appBgInp.value) {
        prefs.appBgColor = appBgInp.value;
        applyAppBackgroundColor(prefs.appBgColor);
      }
      body.querySelectorAll('.shift-code-input').forEach((inp) => {
        const key = inp.dataset.key;
        if (!prefs.shifts[key]) return;
        const val = inp.value.trim().toUpperCase();
        if (val) prefs.shifts[key].code = val;
      });
      body.querySelectorAll('.shift-label-input').forEach((inp) => {
        const key = inp.dataset.key;
        if (CORE_SHIFT_KEYS.includes(key) || !prefs.shifts[key]) return;
        const val = inp.value.trim();
        if (val) prefs.shifts[key].label = val;
      });
      body.querySelectorAll('.shift-hours-input').forEach((inp) => {
        const key = inp.dataset.key;
        if (CORE_SHIFT_KEYS.includes(key) || !prefs.shifts[key]) return;
        prefs.shifts[key].hours = inp.value.trim();
      });
      body.querySelectorAll('.shift-bg-input').forEach((inp) => {
        const key = inp.dataset.key;
        if (!prefs.shifts[key]) return;
        prefs.shifts[key].bg = inp.value;
      });
      body.querySelectorAll('.shift-text-input').forEach((inp) => {
        const key = inp.dataset.key;
        if (!prefs.shifts[key]) return;
        prefs.shifts[key].text = inp.value;
      });
      saveState();
      syncControlsUI();
      renderActiveView();
      closeCustomizeModal();
      showToast('Personalização individual guardada.');
    }

    /* ==================== BACKUP & IMPORTAÇÃO COMPLETA ==================== */

    function exportBackupJSON() {
      const dataStr = JSON.stringify(appState, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_completo_turnos_ep_${formatDateISO(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Backup completo exportado com sucesso!');
    }

    function openShareFallbackModal(reasonText) {
      const reasonEl = document.getElementById('shareFallbackReason');
      if (reasonEl) {
        reasonEl.textContent = reasonText || 'Este navegador bloqueia a partilha direta de ficheiros. Use uma das opções abaixo:';
      }
      document.getElementById('shareBackupFallbackModal').classList.remove('hidden');
    }

    function closeShareFallbackModal() {
      document.getElementById('shareBackupFallbackModal').classList.add('hidden');
    }

    async function shareBackupToDriveJSON() {
      const baseName = `backup_completo_turnos_ep_${formatDateISO(new Date())}`;
      const dataStr = JSON.stringify(appState, null, 2);

      const txtFile = new File([dataStr], `${baseName}.txt`, { type: 'text/plain' });
      const jsonFile = new File([dataStr], `${baseName}.json`, { type: 'application/json' });

      let reason = 'Este navegador não disponibiliza a partilha nativa de ficheiros (comum no PC ou em alguns navegadores móveis).';

      if (typeof navigator.share === 'function') {
        const candidates = [txtFile, jsonFile];
        let triedAny = false;

        for (const candidate of candidates) {
          const canCheck = typeof navigator.canShare === 'function';
          const allowed = canCheck ? navigator.canShare({ files: [candidate] }) : true;
          if (!allowed) continue;

          triedAny = true;
          try {
            await navigator.share({
              title: 'Backup Turnos EP',
              files: [candidate]
            });
            showToast('Backup partilhado com sucesso!');
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
            reason = `O navegador recusou a partilha direta (${err && err.name ? err.name : 'erro'}). Escolha uma opção abaixo:`;
          }
        }

        if (!triedAny) {
          reason = 'Este navegador não permite partilhar ficheiros .json/.txt diretamente (no telemóvel, abra no Google Chrome ou use as opções abaixo):';
        }
      }

      openShareFallbackModal(reason);
    }

    function importBackupJSON(file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target.result);
          if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.elements)) {
            showToast('Ficheiro de backup completo inválido.');
            return;
          }
          const prevSnap = snapshotCalendarDiffState(appState);
          appState = normalizeAppState(parsed);
          saveState();
          syncControlsUI();
          applyCalendarUpdateAfterDiff(prevSnap);
          showToast('Backup completo restaurado com sucesso!');
        } catch (err) {
          showToast('Erro ao ler ficheiro JSON.');
        }
      };
      reader.readAsText(file);
    }

    /* ==================== DRAWER, TOAST & DIÁLOGOS ==================== */

    function openDrawer() {
      document.getElementById('drawerBackdrop').classList.remove('hidden');
      document.getElementById('sideDrawer').classList.remove('-translate-x-full');
    }

    function closeDrawer() {
      document.getElementById('drawerBackdrop').classList.add('hidden');
      document.getElementById('sideDrawer').classList.add('-translate-x-full');
    }

    function openBackupModal() {
      document.getElementById('backupModal').classList.remove('hidden');
    }

    function closeBackupModal() {
      document.getElementById('backupModal').classList.add('hidden');
    }

    let toastTimer = null;
    function showToast(msg) {
      const t = document.getElementById('toastMessage');
      t.textContent = msg;
      t.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => t.classList.add('hidden'), 3400);
    }

    function openConfirmDialog(title, text, onConfirm) {
      document.getElementById('confirmTitle').textContent = title;
      document.getElementById('confirmText').textContent = text;
      confirmCallback = onConfirm;
      document.getElementById('confirmDialog').classList.remove('hidden');
    }

    function closeConfirmDialog() {
      document.getElementById('confirmDialog').classList.add('hidden');
      confirmCallback = null;
    }

    /* ==================== INICIALIZAÇÃO DE EVENTOS ==================== */

    document.addEventListener('DOMContentLoaded', () => {
      try {
        const sortedOnStartup = getHeaderOrderedElements();
        if (sortedOnStartup.length > 0) {
          appState.selectedElement = Number(sortedOnStartup[0].id);
          appState.displayMode = 'individual';
        }
        appState.viewMode = 'month';
        appState.focusedDate = formatDateISO(new Date());
      } catch (err) {
        console.error('[Turnos EP] Erro ao preparar estado inicial:', err);
      }
      try { saveState(true); } catch (err) { console.warn('[Turnos EP] saveState startup:', err); }
      try { syncControlsUI(); } catch (err) { console.error('[Turnos EP] syncControlsUI startup:', err); }
      try { renderActiveView(); } catch (err) { console.error('[Turnos EP] renderActiveView startup:', err); }

      const scrollContainer = document.getElementById('calendarScrollContainer');

      function updateFocusedDateFromScroll() {
        const containerRect = scrollContainer.getBoundingClientRect();
        const anchorY = containerRect.top + 36;

        if (appState.viewMode === 'month') {
          const blocks = document.querySelectorAll('#monthContinuousView .month-block');
          let activeBlock = null;
          for (const blk of blocks) {
            const rect = blk.getBoundingClientRect();
            if (rect.top <= anchorY && rect.bottom > anchorY) {
              activeBlock = blk;
              break;
            }
          }
          if (!activeBlock && blocks.length > 0) {
            let bestDist = Infinity;
            blocks.forEach((blk) => {
              const dist = Math.abs(blk.getBoundingClientRect().top - anchorY);
              if (dist < bestDist) {
                bestDist = dist;
                activeBlock = blk;
              }
            });
          }
          if (activeBlock) {
            const y = Number(activeBlock.dataset.year);
            const m = Number(activeBlock.dataset.month);
            const curFocused = parseDateISO(appState.focusedDate || formatDateISO(new Date()));
            const daysInTargetMonth = new Date(y, m + 1, 0).getDate();
            const safeDay = Math.min(curFocused.getDate(), daysInTargetMonth);
            const newISO = `${y}-${String(m + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
            if (appState.focusedDate !== newISO) {
              appState.focusedDate = newISO;
              saveState(false, true);
            }
          }
        } else if (appState.viewMode === 'week') {
          const blocks = document.querySelectorAll('#weekViewContainer .week-block');
          let activeBlock = null;
          for (const blk of blocks) {
            const rect = blk.getBoundingClientRect();
            if (rect.top <= anchorY && rect.bottom > anchorY) {
              activeBlock = blk;
              break;
            }
          }
          if (!activeBlock && blocks.length > 0) {
            let bestDist = Infinity;
            blocks.forEach((blk) => {
              const dist = Math.abs(blk.getBoundingClientRect().top - anchorY);
              if (dist < bestDist) {
                bestDist = dist;
                activeBlock = blk;
              }
            });
          }
          if (activeBlock && activeBlock.dataset.monday) {
            const mondayISO = activeBlock.dataset.monday;
            const sundayISO = addDaysISO(mondayISO, 6);
            const curISO = appState.focusedDate || formatDateISO(new Date());
            const newISO = (curISO >= mondayISO && curISO <= sundayISO) ? curISO : mondayISO;
            if (appState.focusedDate !== newISO) {
              appState.focusedDate = newISO;
              saveState(false, true);
            }
          }
        } else if (appState.viewMode === 'day') {
          const blocks = document.querySelectorAll('#dayViewContainer .day-block');
          let activeBlock = null;
          for (const blk of blocks) {
            const rect = blk.getBoundingClientRect();
            if (rect.top <= anchorY && rect.bottom > anchorY) {
              activeBlock = blk;
              break;
            }
          }
          if (!activeBlock && blocks.length > 0) {
            let bestDist = Infinity;
            blocks.forEach((blk) => {
              const dist = Math.abs(blk.getBoundingClientRect().top - anchorY);
              if (dist < bestDist) {
                bestDist = dist;
                activeBlock = blk;
              }
            });
          }
          if (activeBlock && activeBlock.dataset.date) {
            const newISO = activeBlock.dataset.date;
            if (appState.focusedDate !== newISO) {
              appState.focusedDate = newISO;
              saveState(false, true);
            }
          }
        }
      }

      let scrollDebounce = null;
      scrollContainer.addEventListener('scroll', () => {
        updateFocusedDateFromScroll();
        if (scrollDebounce) return;
        scrollDebounce = setTimeout(() => {
          scrollDebounce = null;
          const { scrollTop, scrollHeight, clientHeight } = scrollContainer;

          if (appState.viewMode === 'month') {
            if (scrollTop < 350) prependEarlierMonths(3);
            if (scrollTop + clientHeight > scrollHeight - 450) appendLaterMonths(3);
          } else if (appState.viewMode === 'week') {
            if (scrollTop < 250) prependEarlierWeeks(2);
            if (scrollTop + clientHeight > scrollHeight - 350) appendLaterWeeks(2);
          } else if (appState.viewMode === 'day') {
            if (scrollTop < 250) prependEarlierDays(7);
            if (scrollTop + clientHeight > scrollHeight - 350) appendLaterDays(7);
          }
          updateFocusedDateFromScroll();
        }, 120);
      });

      document.getElementById('elementSelect').addEventListener('change', (e) => {
        appState.selectedElement = Number(e.target.value);
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });

      document.getElementById('btnModeIndividual').addEventListener('click', () => {
        appState.displayMode = 'individual';
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });
      document.getElementById('btnModeElTrocas').addEventListener('click', () => {
        appState.displayMode = 'el_trocas';
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });
      document.getElementById('btnModeAll').addEventListener('click', () => {
        appState.displayMode = 'all';
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });

      document.getElementById('btnViewMonth').addEventListener('click', () => {
        updateFocusedDateFromScroll();
        appState.viewMode = 'month';
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });
      document.getElementById('btnViewWeek').addEventListener('click', () => {
        updateFocusedDateFromScroll();
        appState.viewMode = 'week';
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });
      document.getElementById('btnViewDay').addEventListener('click', () => {
        updateFocusedDateFromScroll();
        appState.viewMode = 'day';
        saveState(false, true);
        syncControlsUI();
        renderActiveView();
      });

      const jumpToToday = () => {
        appState.focusedDate = formatDateISO(new Date());
        saveState(false, true);
        renderActiveView();
        closeDrawer();
      };
      document.getElementById('btnToday').addEventListener('click', jumpToToday);
      document.getElementById('btnHeaderToday').addEventListener('click', jumpToToday);

      document.getElementById('btnToggleT1Minus1').addEventListener('click', () => {
        const prefs = getCurrentUserPrefs();
        prefs.t1Minus1 = !Boolean(prefs.t1Minus1);
        saveState();
        syncControlsUI();
        renderActiveView();
        showToast(
          prefs.t1Minus1
            ? 'T0-1 ativado (opção pessoal): Turno 0 (T0) colocado no dia anterior.'
            : 'T0-1 desativado (opção pessoal): Turno 0 (T0) reposto no dia normal.'
        );
      });

      document.getElementById('btnQuickElements').addEventListener('click', () => {
        closeDrawer();
        openElementsModal();
      });
      document.getElementById('btnQuickSchedule').addEventListener('click', () => {
        closeDrawer();
        openScheduleModal();
      });
      document.getElementById('btnQuickSwaps').addEventListener('click', () => {
        closeDrawer();
        openSwapsModal();
      });

      document.getElementById('btnOpenDrawer').addEventListener('click', openDrawer);
      document.getElementById('btnCloseDrawer').addEventListener('click', closeDrawer);
      document.getElementById('drawerBackdrop').addEventListener('click', closeDrawer);

      document.querySelectorAll('.drawer-action').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.nav;
          closeDrawer();
          if (action === 'today') {
            appState.focusedDate = formatDateISO(new Date());
            saveState(false, true);
            renderActiveView();
          } else if (action === 'elements') {
            openElementsModal();
          } else if (action === 'notifications-history') {
            openNotificationsHistoryModal();
          } else if (action === 'guests') {
            openGuestsModal();
          } else if (action === 'schedule') {
            openScheduleModal();
          } else if (action === 'swaps') {
            openSwapsModal();
          } else if (action === 'customize') {
            openCustomizeModal();
          } else if (action === 'script-sync') {
            openScriptSyncModal();
          } else if (action === 'backup') {
            openBackupModal();
          }
        });
      });

      document.getElementById('btnCloseNotificationsHistoryModal')?.addEventListener('click', closeNotificationsHistoryModal);
      document.getElementById('notifHistorySearchInput')?.addEventListener('input', (e) => {
        notifHistSearchQuery = e.target.value || '';
        openNotificationsHistoryModal();
      });
      document.getElementById('btnClearNotifHistorySearch')?.addEventListener('click', () => {
        notifHistSearchQuery = '';
        openNotificationsHistoryModal();
        document.getElementById('notifHistorySearchInput')?.focus();
      });
      document.querySelectorAll('.notif-hist-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          notifHistDirectionFilter = btn.dataset.notifTab || 'all';
          openNotificationsHistoryModal();
        });
      });
      document.querySelectorAll('.notif-hist-status').forEach((btn) => {
        btn.addEventListener('click', () => {
          notifHistStatusFilter = btn.dataset.notifStatus || 'all';
          openNotificationsHistoryModal();
        });
      });
      document.getElementById('btnClearAnsweredNotifHistory')?.addEventListener('click', () => {
        const answeredEntries = buildUserNotificationHistoryEntries().filter((e) => e.statusCategory === 'answered');
        if (answeredEntries.length === 0) {
          showToast('Não existem notificações respondidas para limpar.');
          return;
        }
        const prefs = getCurrentUserPrefs();
        if (!Array.isArray(prefs.hiddenNotifKeys)) prefs.hiddenNotifKeys = [];
        answeredEntries.forEach((e) => {
          if (!prefs.hiddenNotifKeys.includes(e.key)) prefs.hiddenNotifKeys.push(e.key);
        });
        saveState();
        if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
        openNotificationsHistoryModal();
        showToast(`${answeredEntries.length} notificação(ões) respondida(s) removida(s) da sua lista.`);
      });
      document.getElementById('btnCloseBackupModal').addEventListener('click', closeBackupModal);
      document.getElementById('btnBackupShareDrive').addEventListener('click', () => {
        closeBackupModal();
        shareBackupToDriveJSON();
      });
      document.getElementById('btnCloseShareFallbackModal').addEventListener('click', closeShareFallbackModal);
      document.getElementById('btnFallbackDriveWeb').addEventListener('click', () => {
        closeShareFallbackModal();
        exportBackupJSON();
        window.open('https://drive.google.com/drive/my-drive', '_blank', 'noopener');
        showToast('Backup transferido! Carregue o ficheiro no Google Drive aberto.');
      });
      document.getElementById('btnFallbackEmail').addEventListener('click', () => {
        closeShareFallbackModal();
        exportBackupJSON();
        const fileName = `backup_completo_turnos_ep_${formatDateISO(new Date())}.json`;
        const subject = encodeURIComponent(`Backup Turnos EP (${formatDatePT(formatDateISO(new Date()))})`);
        const body = encodeURIComponent(`Em anexo envio o ficheiro de backup (${fileName}).`);
        window.location.href = `mailto:?subject=${subject}&body=${body}`;
      });
      document.getElementById('btnFallbackCopyJson').addEventListener('click', async () => {
        const dataStr = JSON.stringify(appState, null, 2);
        try {
          await navigator.clipboard.writeText(dataStr);
          closeShareFallbackModal();
          showToast('Backup copiado! Pode colar no WhatsApp, Gmail ou Notas.');
        } catch (err) {
          showToast('Não foi possível copiar automaticamente. Use "Exportar backup completo (.json)".');
        }
      });
      document.getElementById('btnBackupExportFull').addEventListener('click', () => {
        closeBackupModal();
        exportBackupJSON();
      });
      document.getElementById('btnBackupImportFull').addEventListener('click', () => {
        closeBackupModal();
        document.getElementById('importJsonInput').click();
      });
      document.getElementById('btnBackupExportElements').addEventListener('click', () => {
        closeBackupModal();
        exportElementsOnlyJSON();
      });
      document.getElementById('btnBackupImportElements').addEventListener('click', () => {
        closeBackupModal();
        document.getElementById('importElementsJsonInput').click();
      });
      document.getElementById('btnBackupClearAll').addEventListener('click', () => {
        closeBackupModal();
        openConfirmDialog(
          'Limpar Todos os Dados',
          'Esta ação vai apagar todos os elementos, escalas, trocas e notas guardadas. Pretende continuar?',
          () => {
            appState = createInitialState();
            saveState();
            syncControlsUI();
            renderActiveView();
            showToast('Todos os dados foram limpos.');
          }
        );
      });

      document.getElementById('importJsonInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) importBackupJSON(file);
        e.target.value = '';
      });

      document.getElementById('importElementsJsonInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) importElementsOnlyJSON(file);
        e.target.value = '';
      });
      document.getElementById('btnExportElementsOnly').addEventListener('click', exportElementsOnlyJSON);
      document.getElementById('btnImportElementsOnly').addEventListener('click', () => {
        document.getElementById('importElementsJsonInput').click();
      });

      document.getElementById('btnCloseElementsModal').addEventListener('click', closeElementsModal);
      document.getElementById('btnSaveElement').addEventListener('click', saveElementFromForm);
      document.getElementById('btnCancelEditElement').addEventListener('click', resetElementForm);
      document.getElementById('btnExportElementsPdf')?.addEventListener('click', exportElementsListToPDF);
      document.getElementById('btnCloseElementsPdfModal')?.addEventListener('click', closeElementsPdfPreviewModal);
      document.getElementById('btnDownloadElementsPdfFile')?.addEventListener('click', downloadElementsListPdf);
      document.getElementById('btnShareElementsPdfFile')?.addEventListener('click', shareElementsListPdf);
      document.getElementById('elSearchInput')?.addEventListener('input', () => {
        renderElementsManagementList();
      });
      document.getElementById('elQuickPickSelect')?.addEventListener('change', (e) => {
        const val = e.target.value;
        if (!val) {
          focusElementNameInputAtTop();
          return;
        }
        const el = getElementById(Number(val));
        if (el && isAdmin()) {
          loadElementIntoAdminForm(el, true);
        } else {
          focusElementNameInputAtTop();
        }
      });
      document.getElementById('elementsSortSelect').addEventListener('change', (e) => {
        appState.elementsSortMode = e.target.value;
        saveState();
        renderElementsManagementList();
      });
      document.getElementById('btnGoToScheduleFromElements').addEventListener('click', () => {
        closeElementsModal();
        openScheduleModal();
      });

      document.getElementById('btnCloseScheduleModal').addEventListener('click', closeScheduleModal);
      document.getElementById('btnCancelEditSchedule').addEventListener('click', resetScheduleForm);
      document.getElementById('btnApplyElementSchedule').addEventListener('click', applyElementSchedule);

      document.getElementById('scheduleElementSelect').addEventListener('change', (e) => {
        const startInp = document.getElementById('scheduleStartDate');
        if (e.target.value && startInp && !startInp.value) {
          startInp.value = appState.focusedDate || formatDateISO(new Date());
          startInp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        updateScheduleApplyButtonState();
      });
      document.getElementById('scheduleStartDate').addEventListener('change', updateScheduleApplyButtonState);
      document.getElementById('scheduleStartDate').addEventListener('input', updateScheduleApplyButtonState);
      document.getElementById('scheduleEndDate').addEventListener('change', updateScheduleApplyButtonState);
      document.getElementById('scheduleEndDate').addEventListener('input', updateScheduleApplyButtonState);
      document.getElementById('scheduleStartCycleSelect').addEventListener('change', updateScheduleApplyButtonState);
      document.getElementById('btnClearScheduleEndDate')?.addEventListener('click', () => {
        const endInp = document.getElementById('scheduleEndDate');
        if (endInp) {
          endInp.value = '';
          updateScheduleApplyButtonState();
          showToast('Data Final retirada: a escala ficará contínua até 3 anos à frente.');
        }
      });

      document.getElementById('scheduleFilterElementSelect').addEventListener('change', (e) => {
        scheduleFilterElementId = Number(e.target.value);
        renderAssignedSchedulesList();
      });
      document.getElementById('btnScheduleFilterIndividual').addEventListener('click', () => {
        scheduleFilterMode = 'individual';
        syncScheduleFilterBarUI();
        renderAssignedSchedulesList();
      });
      document.getElementById('btnScheduleFilterAll').addEventListener('click', () => {
        scheduleFilterMode = 'all';
        syncScheduleFilterBarUI();
        renderAssignedSchedulesList();
      });

      document.getElementById('btnElevatorUp').addEventListener('click', () => {
        const sel = document.getElementById('scheduleStartCycleSelect');
        const validCount = sel.options.length - 1;
        if (validCount <= 0) return;
        if (sel.selectedIndex <= 0) {
          sel.selectedIndex = validCount;
        } else {
          sel.selectedIndex = mod(sel.selectedIndex - 2, validCount) + 1;
        }
        updateScheduleApplyButtonState();
      });
      document.getElementById('btnElevatorDown').addEventListener('click', () => {
        const sel = document.getElementById('scheduleStartCycleSelect');
        const validCount = sel.options.length - 1;
        if (validCount <= 0) return;
        if (sel.selectedIndex <= 0) {
          sel.selectedIndex = 1;
        } else {
          sel.selectedIndex = mod(sel.selectedIndex, validCount) + 1;
        }
        updateScheduleApplyButtonState();
      });

      document.getElementById('swapsFilterElementSelect').addEventListener('change', (e) => {
        swapsFilterElementId = Number(e.target.value);
        selectedNormalSwapId = null;
        renderActiveSwapsList();
      });
      document.getElementById('btnSwapsFilterIndividual').addEventListener('click', () => {
        swapsFilterMode = 'individual';
        selectedNormalSwapId = null;
        syncSwapsFilterBarUI();
        renderActiveSwapsList();
      });
      document.getElementById('btnSwapsFilterAll').addEventListener('click', () => {
        swapsFilterMode = 'all';
        selectedNormalSwapId = null;
        syncSwapsFilterBarUI();
        renderActiveSwapsList();
      });

      document.getElementById('btnCloseSwapsModal').addEventListener('click', closeSwapsModal);
      document.getElementById('btnCloseSwapPdfModal').addEventListener('click', closeSwapPdfModal);
      document.getElementById('btnDownloadCurrentSwapPdf').addEventListener('click', () => downloadCurrentSwapPdf(false));
      document.getElementById('btnShareCurrentSwapPdf').addEventListener('click', shareCurrentSwapPdf);
      document.getElementById('btnDownloadAllSwapPdfs').addEventListener('click', () => downloadCurrentSwapPdf(true));

      document.getElementById('btnCategoryNormal').addEventListener('click', () => {
        activeSwapCategory = 'normal';
        updateSwapCategoryUI();
      });
      document.getElementById('btnCategoryCertas').addEventListener('click', () => {
        activeSwapCategory = 'certas';
        updateSwapCategoryUI();
      });
      document.getElementById('btnSubType12').addEventListener('click', () => {
        activeCertasSubType = '1_2';
        updateCertasSubTypeUI();
      });
      document.getElementById('btnSubType24').addEventListener('click', () => {
        activeCertasSubType = '2_4';
        updateCertasSubTypeUI();
      });


      document.getElementById('normalEl1').addEventListener('change', () => {
        menuNormalSelectedTargets = new Set();
        updateNormalEl1ShiftsDropdown('');
        refreshNormalEl2Dropdown('', '');
        renderMenuTrocaMiniCal();
        renderMenuDestrocaMiniCal();
        updateSwapButtonsDisabledState();
      });
      document.getElementById('normalShiftCode1').addEventListener('change', () => {
        menuNormalSelectedTargets = new Set();
        refreshNormalEl2Dropdown(document.getElementById('normalEl2').value, '');
        renderMenuDestrocaMiniCal();
        updateSwapButtonsDisabledState();
      });
      document.getElementById('normalTargetSearchInput')?.addEventListener('input', () => {
        refreshMenuNormalBroadcastChecklist();
      });
      document.getElementById('btnNormalSelectAllTargets')?.addEventListener('click', () => {
        const dataTroca = document.getElementById('swapStartDate').value;
        const el1Id = Number(document.getElementById('normalEl1').value);
        const shift1Code = document.getElementById('normalShiftCode1').value;
        const eligible = getEligibleNormalSwapCoveringElements(el1Id, shift1Code, dataTroca, '');
        const allSelected = eligible.length > 0 && eligible.every((e) => menuNormalSelectedTargets.has(Number(e.id)));
        if (allSelected) {
          menuNormalSelectedTargets.clear();
        } else {
          eligible.forEach((e) => menuNormalSelectedTargets.add(Number(e.id)));
        }
        refreshMenuNormalBroadcastChecklist();
      });
      document.getElementById('normalEl2').addEventListener('change', () => {
        updateNormalEl2ShiftsDropdown('');
        updateSwapButtonsDisabledState();
      });
      document.getElementById('normalShiftCode2').addEventListener('change', () => {
        updateSwapButtonsDisabledState();
      });
      document.getElementById('swapElA').addEventListener('change', updateSwapButtonsDisabledState);
      document.getElementById('swapElB').addEventListener('change', updateSwapButtonsDisabledState);
      document.getElementById('swapElC').addEventListener('change', updateSwapButtonsDisabledState);
      document.getElementById('swap24Elevador').addEventListener('change', () => {
        refreshCertasElementSelectors();
        updateSwapButtonsDisabledState();
      });

      document.getElementById('btnApplyNormalSwap').addEventListener('click', applyNormalSwapRule);
      document.getElementById('btnApplyCertasSwap').addEventListener('click', applyCertasSwapRule);

      document.getElementById('btnClearAllSwaps').addEventListener('click', () => {
        const categoryLabel = activeSwapCategory === 'normal' ? 'Trocas Normais' : 'Trocas Certas';
        const hasAny = appState.swapRules.some((r) => r.category === activeSwapCategory);
        if (!hasAny) {
          showToast(`Não existem ${categoryLabel} aplicadas para remover.`);
          return;
        }
        openConfirmDialog(
          `Remover ${categoryLabel}`,
          `Deseja remover todas as ${categoryLabel} aplicadas?`,
          () => {
            appState.swapRules.forEach((r) => {
              if (r.category === activeSwapCategory && typeof window.recordDeletedEntity === 'function') {
                window.recordDeletedEntity('swap', r.id);
              }
            });
            appState.swapRules = appState.swapRules.filter((r) => r.category !== activeSwapCategory);
            saveState();
            if (typeof flushPendingAppsScriptSync === 'function') flushPendingAppsScriptSync();
            renderActiveSwapsList();
            renderActiveView();
            if (activeSwapCategory === 'normal') refreshNormalSwapSelectors();
            showToast(`Todas as ${categoryLabel} foram removidas.`);
          }
        );
      });

      document.getElementById('btnCloseDayModal').addEventListener('click', closeDayModal);
      document.getElementById('btnCloseQuickEditModal').addEventListener('click', closeQuickShiftEditModal);

      document.getElementById('btnCloseGuestFormModal')?.addEventListener('click', closeGuestFormModal);
      document.getElementById('btnSaveGuest')?.addEventListener('click', saveGuestFromForm);
      document.getElementById('btnCloseGuestsModal')?.addEventListener('click', closeGuestsModal);
      document.getElementById('btnNewGuestFromAdminModal')?.addEventListener('click', () => openGuestFormModal(null, null));

      document.getElementById('btnCloseCustomizeModal').addEventListener('click', closeCustomizeModal);
      document.getElementById('btnSaveShiftColors').addEventListener('click', saveShiftColors);
      document.getElementById('btnResetShiftColors').addEventListener('click', () => {
        const prefs = getCurrentUserPrefs();
        prefs.shifts = JSON.parse(JSON.stringify(DEFAULT_SHIFTS));
        prefs.appBgColor = '#ffffff';
        applyAppBackgroundColor('#ffffff');
        saveState();
        openCustomizeModal();
        renderActiveView();
        showToast('Cores, siglas e fundo branco padrão repostos para a sua conta.');
      });

      document.getElementById('btnConfirmCancel').addEventListener('click', closeConfirmDialog);
      document.getElementById('btnConfirmOk').addEventListener('click', () => {
        if (typeof confirmCallback === 'function') confirmCallback();
        closeConfirmDialog();
      });

      // Pesquisa rápida por Nr. Escala ou Nome ao digitar com qualquer elevador de elementos selecionado
      const ELEMENT_SELECT_IDS = new Set([
        'elementSelect',
        'elQuickPickSelect',
        'scheduleFilterElementSelect',
        'scheduleElementSelect',
        'swapsFilterElementSelect',
        'normalEl1',
        'normalEl2',
        'swapElA',
        'swapElB',
        'swapElC',
        'quickEditElSelect'
      ]);
      let typeaheadBuffer = '';
      let typeaheadTimer = null;

      document.addEventListener('keydown', (e) => {
        const active = document.activeElement;
        if (!active || active.tagName !== 'SELECT' || !ELEMENT_SELECT_IDS.has(active.id)) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (e.key === 'Backspace') {
          typeaheadBuffer = typeaheadBuffer.slice(0, -1);
          if (typeaheadBuffer) showToast(`🔎 Pesquisa: ${typeaheadBuffer}`);
          return;
        }
        if (e.key.length !== 1 || !/[0-9a-zA-ZÀ-ÿ\s-]/.test(e.key)) return;

        e.preventDefault();
        typeaheadBuffer += e.key;
        clearTimeout(typeaheadTimer);
        typeaheadTimer = setTimeout(() => { typeaheadBuffer = ''; }, 1300);

        const q = typeaheadBuffer.trim().toLowerCase();
        if (!q) return;

        const opts = Array.from(active.options).filter((o) => o.value !== '');
        const isNumeric = /^\d+$/.test(q);

        let match = null;
        if (isNumeric) {
          match = opts.find((o) => {
            const el = getElementById(o.value);
            return el && String(el.scaleNum || '').trim() === q;
          }) || opts.find((o) => {
            const el = getElementById(o.value);
            return el && String(el.scaleNum || '').trim().startsWith(q);
          });
        }
        if (!match) {
          match = opts.find((o) => {
            const el = getElementById(o.value);
            if (!el) return o.textContent.toLowerCase().includes(q);
            const full = `${el.scaleNum || ''} ${el.name || ''} ${el.scaleName || ''}`.toLowerCase();
            return full.includes(q);
          });
        }

        if (match && active.value !== match.value) {
          active.value = match.value;
          active.dispatchEvent(new Event('change', { bubbles: true }));
          showToast(`🔎 ${match.textContent.trim()}`);
        } else if (match) {
          showToast(`🔎 ${match.textContent.trim()}`);
        }
      });

      // ==================== EVENTOS LOGIN, LOGOUT, NOTIFICAÇÕES E FILTRO TROCAS ====================
      document.getElementById('loginForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        if (typeof isChangePassModeInLogin !== 'undefined' && isChangePassModeInLogin) {
          handleChangePasswordInLogin();
        } else {
          handleLoginSubmit();
        }
      });
      document.getElementById('btnToggleChangePassInLogin')?.addEventListener('click', () => {
        if (typeof toggleChangePasswordModeInLogin === 'function') {
          toggleChangePasswordModeInLogin();
        }
      });

      const openSwitchUserScreen = () => {
        saveSession(null);
        closeDrawer();
        document.getElementById('loginEmailInput').value = '';
        document.getElementById('loginPasswordInput').value = '';
        document.getElementById('loginConfirmPasswordInput').value = '';
        resetLoginFormUI();
        document.getElementById('loginOverlay').classList.remove('hidden');
        setTimeout(() => document.getElementById('loginEmailInput')?.focus(), 50);
      };

      document.getElementById('btnLogout')?.addEventListener('click', openSwitchUserScreen);
      document.getElementById('btnSwitchUser')?.addEventListener('click', openSwitchUserScreen);

      document.getElementById('btnOpenNotifications')?.addEventListener('click', () => {
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
          requestBrowserNotificationPermissionFromGesture();
        }
        openNotificationsModal();
      });
      document.getElementById('btnCloseNotificationsModal')?.addEventListener('click', () => {
        document.getElementById('notificationsModal').classList.add('hidden');
      });

      document.getElementById('btnSwapFilterApproved')?.addEventListener('click', () => {
        swapVisibilityMode = 'approved';
        syncSwapVisibilityFilterUI();
        renderActiveView();
        showToast('A mostrar apenas trocas autorizadas por todos.');
      });
      document.getElementById('btnSwapFilterPending')?.addEventListener('click', () => {
        swapVisibilityMode = 'all_with_pending';
        syncSwapVisibilityFilterUI();
        const firstPendingDate = typeof getFirstPendingSwapDateForCurrentUser === 'function'
          ? getFirstPendingSwapDateForCurrentUser()
          : null;
        if (firstPendingDate && typeof jumpCalendarToSwapDate === 'function') {
          const dtObj = parseDateISO(firstPendingDate);
          jumpCalendarToSwapDate(firstPendingDate, true);
          showToast(`A mostrar trocas pendentes (⏳) — ${MONTH_NAMES[dtObj.getMonth()]} ${dtObj.getFullYear()} (${formatDatePT(firstPendingDate)}).`);
        } else {
          renderActiveView();
          showToast('A mostrar trocas autorizadas e trocas por autorizar (⏳).');
        }
      });

      advanceRollingSchedulesToToday(false);
      checkLoginOnStartup();
      if (currentUser && !currentUser.isGuest && Number(currentUser.id) > 0) {
        const loginEl = getElementById(currentUser.id);
        if (loginEl) {
          appState.preferredElementId = Number(loginEl.id);
          appState.selectedElement = Number(loginEl.id);
          appState.displayMode = 'individual';
        }
      }
      appState.viewMode = 'month';
      appState.focusedDate = formatDateISO(new Date());
      saveState(true);
      syncControlsUI();
      renderActiveView();
      maybeAutoOpenNotificationsOnStartup();
    });
