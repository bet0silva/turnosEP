/* ==================== MOTOR DE TURNOS, CICLO DE 6 DIAS, T0-1 E TROCAS ==================== */
    /* ==================== CÁLCULO DE ESCALA BASE & TROCAS ==================== */

    function hasSwapOverrideOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      return appState.swapRules.some((rule) => {
        if (!isSwapRuleVisibleInCalendar(rule)) return false;
        if (rule.category === 'certas') {
          if (dateISO < rule.startDate || dateISO > rule.endDate) return false;
          return Number(rule.elA) === elId || Number(rule.elB) === elId || Number(rule.elC) === elId;
        }
        if (rule.category === 'normal') {
          if (dateISO === rule.startDate || dateISO === rule.endDate) {
            if (Number(rule.el1) === elId || Number(rule.el2) === elId) return true;
          }
          if (isSwapRulePending(rule) && Array.isArray(rule.acceptedBy)) {
            return rule.acceptedBy.some((acc) =>
              acc && acc.endDate === dateISO &&
              (Number(rule.el1) === elId || Number(acc.elementId) === elId)
            );
          }
          return false;
        }
        return false;
      });
    }

    function isAbsenceScheduleCode(code) {
      const c = String(code || '').toUpperCase();
      return c === 'FER' || c === 'FLT';
    }

    function getManualAbsenceOrFolgaOnDate(elementId, dateISO) {
      const manual = getManualItemsForElement(elementId, dateISO);
      if (manual === null) return null;

      const flt = manual.find((it) => String(it.code || '').toUpperCase() === 'FLT');
      if (flt) {
        return { code: 'FLT', label: 'Falta', startDate: dateISO, endDate: dateISO, isManual: true };
      }
      const fer = manual.find((it) => String(it.code || '').toUpperCase() === 'FER');
      if (fer) {
        return { code: 'FER', label: 'Férias', startDate: dateISO, endDate: dateISO, isManual: true };
      }
      return null;
    }

    function getAbsenceScheduleOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      const manual = getManualItemsForElement(elId, dateISO);
      if (manual !== null) {
        return getManualAbsenceOrFolgaOnDate(elId, dateISO);
      }

      for (let i = appState.schedules.length - 1; i >= 0; i--) {
        const sch = appState.schedules[i];
        if (Number(sch.elementId) !== elId) continue;
        if (dateISO >= sch.startDate && dateISO <= sch.endDate) {
          const code = String(sch.startCycleIndex || '').toUpperCase();
          if (code === 'FER' || code === 'FLT') {
            return {
              code,
              label: code === 'FLT' ? 'Falta' : 'Férias',
              startDate: sch.startDate,
              endDate: sch.endDate,
              isManual: false
            };
          }
          return null;
        }
      }
      return null;
    }

    function findAbsenceScheduleInRange(elementId, startDate, endDate) {
      const elId = Number(elementId);
      const totalDays = diffDays(startDate, endDate);
      for (let d = 0; d <= totalDays; d++) {
        const curISO = addDaysISO(startDate, d);
        const abs = getAbsenceScheduleOnDate(elId, curISO);
        if (abs && (abs.code === 'FER' || abs.code === 'FLT')) return abs;
      }
      return null;
    }

    function isOnFeriasSchedule(elementId, dateISO) {
      return getAbsenceScheduleOnDate(elementId, dateISO) !== null;
    }

    function getExplicitBaseShift(elementId, dateISO) {
      const absence = getAbsenceScheduleOnDate(elementId, dateISO);
      if (absence) return absence.code;
      if (hasSwapOverrideOnDate(elementId, dateISO)) return null;

      const elId = Number(elementId);
      for (let i = appState.schedules.length - 1; i >= 0; i--) {
        const sch = appState.schedules[i];
        if (Number(sch.elementId) !== elId) continue;
        if (dateISO >= sch.startDate && dateISO <= sch.endDate) {
          if (isAbsenceScheduleCode(sch.startCycleIndex)) {
            return String(sch.startCycleIndex).toUpperCase();
          }
          const d = diffDays(sch.startDate, dateISO);
          const idx = mod(Number(sch.startCycleIndex) + d, 6);
          return CYCLE_SEQUENCE[idx];
        }
      }
      return null;
    }

    function getEffectiveBaseShift(elementId, dateISO) {
      const explicit = getExplicitBaseShift(elementId, dateISO);
      if (explicit !== null) return explicit;

      const elId = Number(elementId);
      for (let i = appState.swapRules.length - 1; i >= 0; i--) {
        const rule = appState.swapRules[i];
        if (!isSwapRuleVisibleInCalendar(rule)) continue;
        if (rule.category !== 'certas') continue;
        if (dateISO < rule.startDate || dateISO > rule.endDate) continue;

        let startIdx = null;
        if (Number(rule.elA) === elId) startIdx = rule.elevador === '08-16' ? 2 : 4;
        else if (Number(rule.elB) === elId) startIdx = rule.elevador === '08-16' ? 4 : 2;
        else if (Number(rule.elC) === elId) startIdx = 0;

        if (startIdx !== null) {
          const d = diffDays(rule.startDate, dateISO);
          return CYCLE_SEQUENCE[mod(startIdx + d, 6)];
        }
      }
      return null;
    }

    function getCustomShiftSigla(code) {
      if (!code) return '';
      const clean = String(code).split('|')[0];
      return getShiftConfig(clean).code || clean;
    }

    function applyCertaRuleToItems(rule, elId, dateISO, currentItems) {
      const elA = Number(rule.elA);
      const elB = Number(rule.elB);
      const elC = Number(rule.elC);
      if (elId !== elA && elId !== elB && elId !== elC) return currentItems;

      let items = [];
      const d = diffDays(rule.startDate, dateISO);
      const phase = mod(d, 6);

      const objA = getElementById(elA);
      const objB = getElementById(elB);
      const objC = getElementById(elC);
      const nameA = objA ? getFirstAndLastName(objA.name) : 'A';
      const nameB = objB ? getFirstAndLastName(objB.name) : 'B';
      const nameC = objC ? getFirstAndLastName(objC.name) : 'C';

      const curElObj = getElementById(elId);
      const setRestFromSwap = (noteText, coveringEl = null, ownerEl = curElObj, swappedShiftCode = '') => {
        items = [{
          code: 'F',
          swapped: false,
          swapFolga: true,
          swappedShiftCode: String(swappedShiftCode || '').toUpperCase(),
          doerEl: coveringEl || curElObj,
          ownerEl: ownerEl || curElObj,
          note: noteText
        }];
      };

      if (rule.subType === '1_2') {
        if (phase === 0) {
          if (elId === elA) setRestFromSwap(`Troca 1/2: Folga (${nameB} faz o seu ${getCustomShiftSigla('T3')} (16-00))`, objB, objA, 'T3');
          if (elId === elB) items = [
            { code: 'T1', swapped: false, note: '' },
            { code: 'T3', swapped: true, doerEl: objB, ownerEl: objA, note: `Troca 1/2: faz ${getCustomShiftSigla('T1')} (08-16) próprio + ${getCustomShiftSigla('T3')} (16-00) de ${nameA}` }
          ];
          if (elId === elC) items = [{ code: 'T0', swapped: false, note: '' }];
        } else if (phase === 1) {
          if (elId === elA) items = [{ code: 'T2', swapped: true, doerEl: objA, ownerEl: objB, note: `Troca 1/2: faz ${getCustomShiftSigla('T2')} (08-19) de ${nameB}` }];
          if (elId === elB) setRestFromSwap(`Troca 1/2: Folga (${nameA} faz o seu ${getCustomShiftSigla('T2')} (08-19))`, objA, objB, 'T2');
          if (elId === elC) items = [{ code: 'F', swapped: false, note: '' }];
        } else if (phase === 2) {
          if (elId === elA) items = [{ code: 'T0', swapped: false, note: '' }];
          if (elId === elB) setRestFromSwap(`Troca 1/2: Folga (${nameC} faz o seu ${getCustomShiftSigla('T3')} (16-00))`, objC, objB, 'T3');
          if (elId === elC) items = [
            { code: 'T1', swapped: false, note: '' },
            { code: 'T3', swapped: true, doerEl: objC, ownerEl: objB, note: `Troca 1/2: faz ${getCustomShiftSigla('T1')} (08-16) próprio + ${getCustomShiftSigla('T3')} (16-00) de ${nameB}` }
          ];
        } else if (phase === 3) {
          if (elId === elA) items = [{ code: 'F', swapped: false, note: '' }];
          if (elId === elB) items = [{ code: 'T2', swapped: true, doerEl: objB, ownerEl: objC, note: `Troca 1/2: faz ${getCustomShiftSigla('T2')} (08-19) de ${nameC}` }];
          if (elId === elC) setRestFromSwap(`Troca 1/2: Folga (${nameB} faz o seu ${getCustomShiftSigla('T2')} (08-19))`, objB, objC, 'T2');
        } else if (phase === 4) {
          if (elId === elA) items = [
            { code: 'T1', swapped: false, note: '' },
            { code: 'T3', swapped: true, doerEl: objA, ownerEl: objC, note: `Troca 1/2: faz ${getCustomShiftSigla('T1')} (08-16) próprio + ${getCustomShiftSigla('T3')} (16-00) de ${nameC}` }
          ];
          if (elId === elB) items = [{ code: 'T0', swapped: false, note: '' }];
          if (elId === elC) setRestFromSwap(`Troca 1/2: Folga (${nameA} faz o seu ${getCustomShiftSigla('T3')} (16-00))`, objA, objC, 'T3');
        } else if (phase === 5) {
          if (elId === elA) setRestFromSwap(`Troca 1/2: Folga (${nameC} faz o seu ${getCustomShiftSigla('T2')} (08-19))`, objC, objA, 'T2');
          if (elId === elB) items = [{ code: 'F', swapped: false, note: '' }];
          if (elId === elC) items = [{ code: 'T2', swapped: true, doerEl: objC, ownerEl: objA, note: `Troca 1/2: faz ${getCustomShiftSigla('T2')} (08-19) de ${nameA}` }];
        }
      } else if (rule.subType === '2_4') {
        const elev = rule.elevador || '16-00';

        if (elev === '16-00' || elev === '00-08') {
          if (phase === 0) {
            if (elId === elA) {
              items = [
                {
                  code: 'T0',
                  swapped: true,
                  doerEl: objA,
                  ownerEl: objC,
                  t0Minus1Folga: {
                    code: 'F',
                    swapped: false,
                    swapFolga: true,
                    swappedShiftCode: 'T3',
                    doerEl: objB,
                    ownerEl: objA,
                    note: `Troca 2/4: Folga (${nameB} faz o seu ${getCustomShiftSigla('T3')} (16-00))`
                  },
                  note: `Troca 2/4: faz ${getCustomShiftSigla('T0')} (00-08) de ${nameC}`
                }
              ];
            }
            if (elId === elB) {
              items = [
                { code: 'T1', swapped: false, note: '' },
                { code: 'T3', swapped: true, doerEl: objB, ownerEl: objA, note: `Troca 2/4: faz ${getCustomShiftSigla('T1')} (08-16) próprio + ${getCustomShiftSigla('T3')} (16-00) de ${nameA}` }
              ];
            }
            if (elId === elC) {
              setRestFromSwap(`Troca 2/4: Folga (${nameA} faz o seu ${getCustomShiftSigla('T0')} (00-08))`, objA, objC, 'T0');
            }
          } else if (phase === 1) {
            if (elId === elA) items = [{ code: 'F', swapped: false, note: '' }];
            if (elId === elB) items = [{ code: 'T2', swapped: false, note: '' }];
            if (elId === elC) items = [{ code: 'F', swapped: false, note: '' }];
          } else if (phase === 2) {
            if (elId === elA) {
              setRestFromSwap(`Troca 2/4: Folga (${nameB} faz o seu ${getCustomShiftSigla('T0')} (00-08))`, objB, objA, 'T0');
            }
            if (elId === elB) {
              items = [
                {
                  code: 'T0',
                  swapped: true,
                  doerEl: objB,
                  ownerEl: objA,
                  t0Minus1Folga: {
                    code: 'F',
                    swapped: false,
                    swapFolga: true,
                    swappedShiftCode: 'T3',
                    doerEl: objC,
                    ownerEl: objB,
                    note: `Troca 2/4: Folga (${nameC} faz o seu ${getCustomShiftSigla('T3')} (16-00))`
                  },
                  note: `Troca 2/4: faz ${getCustomShiftSigla('T0')} (00-08) de ${nameA}`
                }
              ];
            }
            if (elId === elC) {
              items = [
                { code: 'T1', swapped: false, note: '' },
                { code: 'T3', swapped: true, doerEl: objC, ownerEl: objB, note: `Troca 2/4: faz ${getCustomShiftSigla('T1')} (08-16) próprio + ${getCustomShiftSigla('T3')} (16-00) de ${nameB}` }
              ];
            }
          } else if (phase === 3) {
            if (elId === elA) items = [{ code: 'F', swapped: false, note: '' }];
            if (elId === elB) items = [{ code: 'F', swapped: false, note: '' }];
            if (elId === elC) items = [{ code: 'T2', swapped: false, note: '' }];
          } else if (phase === 4) {
            if (elId === elA) {
              items = [
                { code: 'T1', swapped: false, note: '' },
                { code: 'T3', swapped: true, doerEl: objA, ownerEl: objC, note: `Troca 2/4: faz ${getCustomShiftSigla('T1')} (08-16) próprio + ${getCustomShiftSigla('T3')} (16-00) de ${nameC}` }
              ];
            }
            if (elId === elB) {
              setRestFromSwap(`Troca 2/4: Folga (${nameC} faz o seu ${getCustomShiftSigla('T0')} (00-08))`, objC, objB, 'T0');
            }
            if (elId === elC) {
              items = [
                {
                  code: 'T0',
                  swapped: true,
                  doerEl: objC,
                  ownerEl: objB,
                  t0Minus1Folga: {
                    code: 'F',
                    swapped: false,
                    swapFolga: true,
                    swappedShiftCode: 'T3',
                    doerEl: objA,
                    ownerEl: objC,
                    note: `Troca 2/4: Folga (${nameA} faz o seu ${getCustomShiftSigla('T3')} (16-00))`
                  },
                  note: `Troca 2/4: faz ${getCustomShiftSigla('T0')} (00-08) de ${nameB}`
                }
              ];
            }
          } else if (phase === 5) {
            if (elId === elA) items = [{ code: 'T2', swapped: false, note: '' }];
            if (elId === elB) items = [{ code: 'F', swapped: false, note: '' }];
            if (elId === elC) items = [{ code: 'F', swapped: false, note: '' }];
          }
        } else if (elev === '08-16') {
          if (phase === 0) {
            if (elId === elA) setRestFromSwap(`Troca 2/4: Folga (${nameB} faz o seu ${getCustomShiftSigla('T1')} (08-16))`, objB, objA, 'T1');
            if (elId === elB) items = [
              { code: 'T1', swapped: true, doerEl: objB, ownerEl: objA, note: `Troca 2/4: faz ${getCustomShiftSigla('T1')} (08-16) de ${nameA} + T3 (16-00) próprio` },
              { code: 'T3', swapped: false, note: '' }
            ];
            if (elId === elC) items = [{ code: 'T0', swapped: false, note: '' }];
          } else if (phase === 1) {
            if (elId === elA) setRestFromSwap(`Troca 2/4: Folga (${nameB} faz o seu ${getCustomShiftSigla('T2')} (08-19))`, objB, objA, 'T2');
            if (elId === elB) items = [
              { code: 'T2', swapped: true, doerEl: objB, ownerEl: objA, note: `Troca 2/4: faz ${getCustomShiftSigla('T2')} (08-19) de ${nameA}` }
            ];
            if (elId === elC) items = [{ code: 'F', swapped: false, note: '' }];
          } else if (phase === 2) {
            if (elId === elA) items = [
              { code: 'T1', swapped: true, doerEl: objA, ownerEl: objC, note: `Troca 2/4: faz ${getCustomShiftSigla('T1')} (08-16) de ${nameC} + T3 (16-00) próprio` },
              { code: 'T3', swapped: false, note: '' }
            ];
            if (elId === elB) items = [{ code: 'T0', swapped: false, note: '' }];
            if (elId === elC) setRestFromSwap(`Troca 2/4: Folga (${nameA} faz o seu ${getCustomShiftSigla('T1')} (08-16))`, objA, objC, 'T1');
          } else if (phase === 3) {
            if (elId === elA) items = [
              { code: 'T2', swapped: true, doerEl: objA, ownerEl: objC, note: `Troca 2/4: faz ${getCustomShiftSigla('T2')} (08-19) de ${nameC}` }
            ];
            if (elId === elB) items = [{ code: 'F', swapped: false, note: '' }];
            if (elId === elC) setRestFromSwap(`Troca 2/4: Folga (${nameA} faz o seu ${getCustomShiftSigla('T2')} (08-19))`, objA, objC, 'T2');
          } else if (phase === 4) {
            if (elId === elA) items = [{ code: 'T0', swapped: false, note: '' }];
            if (elId === elB) setRestFromSwap(`Troca 2/4: Folga (${nameC} faz o seu ${getCustomShiftSigla('T1')} (08-16))`, objC, objB, 'T1');
            if (elId === elC) items = [
              { code: 'T1', swapped: true, doerEl: objC, ownerEl: objB, note: `Troca 2/4: faz ${getCustomShiftSigla('T1')} (08-16) de ${nameB} + T3 (16-00) próprio` },
              { code: 'T3', swapped: false, note: '' }
            ];
          } else if (phase === 5) {
            if (elId === elA) items = [{ code: 'F', swapped: false, note: '' }];
            if (elId === elB) setRestFromSwap(`Troca 2/4: Folga (${nameC} faz o seu ${getCustomShiftSigla('T2')} (08-19))`, objC, objB, 'T2');
            if (elId === elC) items = [
              { code: 'T2', swapped: true, doerEl: objC, ownerEl: objB, note: `Troca 2/4: faz ${getCustomShiftSigla('T2')} (08-19) de ${nameB}` }
            ];
          }
        } else if (elev === '08-19') {
          const baseCode = CYCLE_SEQUENCE[mod((elId === elA ? 4 : elId === elB ? 2 : 0) + d, 6)];
          items = [{ code: baseCode, swapped: false, note: '' }];
          const addSwappedShift = (code, noteText, ownerEl) => {
            items = items.filter((it) => it.code !== 'F');
            items.unshift({ code, swapped: true, doerEl: curElObj, ownerEl, note: noteText });
          };
          if (phase === 0) {
            if (elId === elA) setRestFromSwap(`Troca 2/4: ${nameB} faz o seu ${getCustomShiftSigla('T2')}`, objB, objA, 'T2');
            if (elId === elB) addSwappedShift('T2', `Troca 2/4: faz ${getCustomShiftSigla('T2')} de ${nameA}`, objA);
          } else if (phase === 1) {
            if (elId === elC) setRestFromSwap(`Troca 2/4: ${nameA} faz o seu ${getCustomShiftSigla('T1')}`, objA, objC, 'T1');
            if (elId === elA) addSwappedShift('T1', `Troca 2/4: faz ${getCustomShiftSigla('T1')} de ${nameC}`, objC);
          } else if (phase === 2) {
            if (elId === elC) setRestFromSwap(`Troca 2/4: ${nameA} faz o seu ${getCustomShiftSigla('T2')}`, objA, objC, 'T2');
            if (elId === elA) addSwappedShift('T2', `Troca 2/4: faz ${getCustomShiftSigla('T2')} de ${nameC}`, objC);
          } else if (phase === 3) {
            if (elId === elB) setRestFromSwap(`Troca 2/4: ${nameC} faz o seu ${getCustomShiftSigla('T1')}`, objC, objB, 'T1');
            if (elId === elC) addSwappedShift('T1', `Troca 2/4: faz ${getCustomShiftSigla('T1')} de ${nameB}`, objB);
          } else if (phase === 4) {
            if (elId === elB) setRestFromSwap(`Troca 2/4: ${nameC} faz o seu ${getCustomShiftSigla('T2')}`, objC, objB, 'T2');
            if (elId === elC) addSwappedShift('T2', `Troca 2/4: faz ${getCustomShiftSigla('T2')} de ${nameB}`, objB);
          } else if (phase === 5) {
            if (elId === elA) setRestFromSwap(`Troca 2/4: ${nameB} faz o seu ${getCustomShiftSigla('T1')}`, objB, objA, 'T1');
            if (elId === elB) addSwappedShift('T1', `Troca 2/4: faz ${getCustomShiftSigla('T1')} de ${nameA}`, objA);
          }
        }
      }

      return items;
    }

    function getItemsBeforeNormalSwaps(elementId, dateISO) {
      const elId = Number(elementId);
      const manual = getManualItemsForElement(elId, dateISO);
      const hasCertasOnDate = (appState.swapRules || []).some((rule) =>
        rule && rule.category === 'certas' && isSwapRuleVisibleInCalendar(rule) &&
        dateISO >= rule.startDate && dateISO <= rule.endDate &&
        [Number(rule.elA), Number(rule.elB), Number(rule.elC)].includes(elId)
      );

      let items;
      let manualWorkItems = [];
      let manualOnlyFolga = false;

      if (manual !== null) {
        const hasAbsence = manual.some((it) => isAbsenceScheduleCode(it.code));
        if (hasAbsence) {
          return manual.map((it) => ({ ...it }));
        }
        manualWorkItems = manual.filter((it) => WORK_SHIFT_CODES.includes(it.code));
        manualOnlyFolga = manualWorkItems.length === 0 && manual.some((it) => String(it.code || '').toUpperCase() === 'F');

        if (!hasCertasOnDate && (manualOnlyFolga || manual.length === 0)) {
          return manual.map((it) => ({ ...it }));
        }
        if (!hasCertasOnDate) {
          items = manual.map((it) => ({ ...it }));
        } else {
          const baseCode = getEffectiveBaseShift(elId, dateISO);
          items = baseCode ? [{ code: baseCode, swapped: false, note: '' }] : [];
        }
      } else {
        const baseCode = getEffectiveBaseShift(elId, dateISO);
        items = baseCode ? [{ code: baseCode, swapped: false, note: '' }] : [];
      }

      for (const rule of appState.swapRules) {
        if (!isSwapRuleVisibleInCalendar(rule)) continue;
        if (rule.category !== 'certas') continue;
        if (dateISO < rule.startDate || dateISO > rule.endDate) continue;
        items = applyCertaRuleToItems(rule, elId, dateISO, items);
        if (isSwapRulePending(rule)) {
          items = items.map((it) => ({
            ...it,
            pending: it.swapped ? true : Boolean(it.pending),
            note: it.note ? `[Por autorizar] ${it.note}` : (it.swapped ? '[Por autorizar]' : '')
          }));
        }
      }

      if (hasCertasOnDate && manualWorkItems.length > 0 && isManualAvulsoCompatibleWithCertas(elId, dateISO, manual)) {
        const certasCodes = new Set(items.filter((it) => WORK_SHIFT_CODES.includes(it.code)).map((it) => it.code));
        const keptManualWork = manualWorkItems
          .filter((mw) => !certasCodes.has(mw.code))
          .map((mw) => ({
            ...mw,
            swapped: true,
            note: mw.note || 'Turno avulso compatível mantido com Troca Certa'
          }));
        items = [...keptManualWork, ...items.filter((it) => it.code !== 'F')];
      }

      return items;
    }

    const WORK_SHIFT_CODES = ['T0', 'T1', 'T2', 'T3'];

    function getBaseOrCertaWorkShiftsForElementOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      for (let i = appState.schedules.length - 1; i >= 0; i--) {
        const sch = appState.schedules[i];
        if (Number(sch.elementId) !== elId) continue;
        if (dateISO >= sch.startDate && dateISO <= sch.endDate) {
          if (isAbsenceScheduleCode(sch.startCycleIndex)) continue;
          const d = diffDays(sch.startDate, dateISO);
          const idx = mod(Number(sch.startCycleIndex) + d, 6);
          const code = CYCLE_SEQUENCE[idx];
          if (WORK_SHIFT_CODES.includes(code)) {
            return [{ code, swapped: false, note: '' }];
          }
        }
      }
      const beforeNormal = getItemsBeforeNormalSwaps(elId, dateISO);
      return beforeNormal.filter((it) => WORK_SHIFT_CODES.includes(it.code));
    }

    function getWorkShiftsForElementOnDate(elementId, dateISO) {
      const manual = getManualItemsForElement(elementId, dateISO);
      if (manual !== null) {
        const hasAbsence = manual.some((it) => isAbsenceScheduleCode(it.code));
        if (hasAbsence) return [];
        return manual.filter((it) => WORK_SHIFT_CODES.includes(it.code));
      }
      const items = getComputedDayItemsForElement(elementId, dateISO);
      const currentWork = items.filter((it) => WORK_SHIFT_CODES.includes(it.code));
      if (currentWork.length > 0) return currentWork;
      return getBaseOrCertaWorkShiftsForElementOnDate(elementId, dateISO);
    }

    function ensureElementHasOwnBaseShiftOnDate(items, elId, dateISO, excludeCode = null) {
      const hasWork = items.some((it) => WORK_SHIFT_CODES.includes(it.code));
      if (hasWork) return items;
      if (getManualItemsForElement(elId, dateISO) !== null) return items;

      for (let i = appState.schedules.length - 1; i >= 0; i--) {
        const sch = appState.schedules[i];
        if (Number(sch.elementId) !== elId) continue;
        if (dateISO >= sch.startDate && dateISO <= sch.endDate) {
          if (isAbsenceScheduleCode(sch.startCycleIndex)) continue;
          const d = diffDays(sch.startDate, dateISO);
          const idx = mod(Number(sch.startCycleIndex) + d, 6);
          const baseCode = CYCLE_SEQUENCE[idx];
          if (WORK_SHIFT_CODES.includes(baseCode) && baseCode !== excludeCode) {
            return [{ code: baseCode, swapped: false, note: '' }];
          }
        }
      }
      return items;
    }

    function getComputedDayItemsForElement(elementId, dateISO) {
      const elId = Number(elementId);
      let items = getItemsBeforeNormalSwaps(elId, dateISO).map((it) => ({ ...it }));

      for (const rule of appState.swapRules) {
        if (!isSwapRuleVisibleInCalendar(rule)) continue;
        if (rule.category !== 'normal') continue;
        const rulePending = isSwapRulePending(rule);
        const pendPrefix = rulePending ? '[Por autorizar] ' : '';

        const el1 = Number(rule.el1);
        const el2 = Number(rule.el2);
        const isPendingTarget = rulePending && Array.isArray(rule.targetIds) && rule.targetIds.map(Number).includes(elId);
        const isPendingAcceptedResponder = rulePending && Array.isArray(rule.acceptedBy) && rule.acceptedBy.some((acc) => Number(acc && acc.elementId) === elId);
        if (elId !== el1 && elId !== el2 && !isPendingTarget && !isPendingAcceptedResponder) continue;

        const e1Obj = getElementById(el1);
        const e2Obj = getElementById(el2);
        const name1 = e1Obj ? getFirstAndLastName(e1Obj.name) : 'El.1';
        const name2 = e2Obj ? getFirstAndLastName(e2Obj.name) : 'El.2';

        const dataTroca = rule.startDate;
        const dataDestroca = rule.endDate;
        const turnoEl1 = rule.shiftCode1 || rule.shiftCode;
        const shift1CodesList = parseShiftCodesList(turnoEl1);

        const rawShift2 = String(rule.shiftCode2 || rule.shiftCode || '');
        const [turnoEl2Clean, shift2Source] = rawShift2.includes('|')
          ? rawShift2.split('|')
          : [rawShift2, (dataTroca === dataDestroca ? 'TROCA' : 'DESTROCA')];
        const shift2CodesList = parseShiftCodesList(turnoEl2Clean);

        const isSameDayAccumulation = Boolean(dataDestroca && (shift2Source === 'TROCA' || dataTroca === dataDestroca));

        const turnoEl1Desc = turnoEl1 ? formatShiftCodeAndHoursForUser(turnoEl1) : '';
        const turnoEl2Desc = turnoEl2Clean ? formatShiftCodeAndHoursForUser(turnoEl2Clean) : '';

        if (isSameDayAccumulation) {
          if (dateISO === dataTroca && shift2CodesList.length > 0) {
            if (elId === el1) {
              items = ensureElementHasOwnBaseShiftOnDate(items, elId, dateISO, shift2CodesList[0]);
              items = items.filter((it) => it.code !== 'F');
              shift2CodesList.forEach((sc2) => {
                items.push({
                  code: sc2,
                  swapped: true,
                  isNormalSwap: true,
                  doerEl: e1Obj,
                  ownerEl: e2Obj,
                  pending: rulePending,
                  note: `${pendPrefix}Acumula ${turnoEl2Desc} de ${name2} (mantém ${turnoEl1Desc || 'turno próprio'})`
                });
              });
            } else if (elId === el2) {
              shift2CodesList.forEach((sc2) => {
                const idx = items.findIndex((it) => it.code === sc2);
                if (idx !== -1) items.splice(idx, 1);
              });
              const hasOtherWork = items.some((it) => WORK_SHIFT_CODES.includes(it.code));
              if (!hasOtherWork) {
                items = [{
                  code: 'F',
                  swapped: false,
                  swapFolga: true,
                  isNormalSwap: true,
                  doerEl: e1Obj,
                  ownerEl: e2Obj,
                  swappedShiftCode: shift2CodesList.join('+'),
                  pending: rulePending,
                  note: `${pendPrefix}Folga derivada de troca (${name1} acumula ${turnoEl2Desc})`
                }];
              } else {
                const cededSummary = shift2CodesList.map((sc2) => ({
                  code: sc2,
                  sigla: getCustomShiftSigla(sc2),
                  doerName: e1Obj ? formatElementAbbreviatedName(e1Obj) : (rulePending ? 'pendente' : ''),
                  pending: rulePending
                }));
                items = items
                  .filter((it) => it.code !== 'F')
                  .map((it) => ({
                    ...it,
                    cededNormalSwaps: [
                      ...(Array.isArray(it.cededNormalSwaps) ? it.cededNormalSwaps : []),
                      ...cededSummary
                    ],
                    pending: it.pending || (rulePending && cededSummary.length > 0)
                  }));
              }
            }
          }
        } else {
          if (dateISO === dataTroca && shift1CodesList.length > 0) {
            if (elId === el1) {
              shift1CodesList.forEach((sc1) => {
                const idx = items.findIndex((it) => it.code === sc1);
                if (idx !== -1) items.splice(idx, 1);
              });
              const hasOtherWork = items.some((it) => WORK_SHIFT_CODES.includes(it.code));
              if (!hasOtherWork) {
                items = [{
                  code: 'F',
                  swapped: false,
                  swapFolga: true,
                  isNormalSwap: true,
                  doerEl: e2Obj || e1Obj,
                  ownerEl: e1Obj,
                  swappedShiftCode: shift1CodesList.join('+'),
                  pending: rulePending,
                  note: `${pendPrefix}Folga derivada de troca (${name2} faz ${turnoEl1Desc})`
                }];
              } else {
                const cededSummary = shift1CodesList.map((sc1) => ({
                  code: sc1,
                  sigla: getCustomShiftSigla(sc1),
                  doerName: e2Obj ? formatElementAbbreviatedName(e2Obj) : (rulePending ? 'pendente' : ''),
                  pending: rulePending
                }));
                items = items
                  .filter((it) => it.code !== 'F')
                  .map((it) => ({
                    ...it,
                    cededNormalSwaps: [
                      ...(Array.isArray(it.cededNormalSwaps) ? it.cededNormalSwaps : []),
                      ...cededSummary
                    ],
                    pending: it.pending || (rulePending && cededSummary.length > 0)
                  }));
              }
            } else if (elId === el2 || isPendingTarget) {
              const curDoerObj = getElementById(elId);
              items = ensureElementHasOwnBaseShiftOnDate(items, elId, dateISO, shift1CodesList[0]);
              items = items.filter((it) => it.code !== 'F');

              const existingWorkCodes = items
                .filter((it) => WORK_SHIFT_CODES.includes(it.code))
                .map((it) => formatShiftCodeAndHoursForUser(it.code));

              const extraNote = existingWorkCodes.length > 0
                ? ` (mantém ${existingWorkCodes.join(' + ')})`
                : '';

              shift1CodesList.forEach((sc1) => {
                const alreadyHasSc1 = items.some((it) => it.code === sc1);
                if (alreadyHasSc1) {
                  items = items.map((it) => it.code === sc1
                    ? {
                        ...it,
                        swapped: true,
                        isNormalSwap: true,
                        doerEl: curDoerObj,
                        ownerEl: e1Obj,
                        pending: it.pending || rulePending,
                        note: `${pendPrefix}Faz ${turnoEl1Desc} de ${name1}${extraNote}`
                      }
                    : it
                  );
                } else {
                  items.push({
                    code: sc1,
                    swapped: true,
                    isNormalSwap: true,
                    doerEl: curDoerObj,
                    ownerEl: e1Obj,
                    pending: rulePending,
                    note: `${pendPrefix}Faz ${turnoEl1Desc} de ${name1}${extraNote}`
                  });
                }
              });
            }
          }

          if (dataDestroca && dateISO === dataDestroca && shift2CodesList.length > 0) {
            if (elId === el1) {
              items = ensureElementHasOwnBaseShiftOnDate(items, elId, dateISO, shift2CodesList[0]);
              items = items.filter((it) => it.code !== 'F');
              shift2CodesList.forEach((sc2) => {
                items.push({
                  code: sc2,
                  swapped: true,
                  isNormalSwap: true,
                  doerEl: e1Obj,
                  ownerEl: e2Obj,
                  pending: rulePending,
                  note: `${pendPrefix}Destroca (ref. ${formatDatePT(dataTroca)}): faz ${turnoEl2Desc} de ${name2}`
                });
              });
            } else if (elId === el2) {
              shift2CodesList.forEach((sc2) => {
                const idx = items.findIndex((it) => it.code === sc2);
                if (idx !== -1) items.splice(idx, 1);
              });
              const hasOtherWork = items.some((it) => WORK_SHIFT_CODES.includes(it.code));
              if (!hasOtherWork) {
                items = [{
                  code: 'F',
                  swapped: false,
                  swapFolga: true,
                  isNormalSwap: true,
                  doerEl: e1Obj,
                  ownerEl: e2Obj,
                  swappedShiftCode: shift2CodesList.join('+'),
                  pending: rulePending,
                  note: `${pendPrefix}Folga derivada de destroca (ref. ${formatDatePT(dataTroca)}: ${name1} faz ${turnoEl2Desc})`
                }];
              } else {
                const cededSummary = shift2CodesList.map((sc2) => ({
                  code: sc2,
                  sigla: getCustomShiftSigla(sc2),
                  doerName: e1Obj ? formatElementAbbreviatedName(e1Obj) : (rulePending ? 'pendente' : ''),
                  pending: rulePending
                }));
                items = items
                  .filter((it) => it.code !== 'F')
                  .map((it) => ({
                    ...it,
                    cededNormalSwaps: [
                      ...(Array.isArray(it.cededNormalSwaps) ? it.cededNormalSwaps : []),
                      ...cededSummary
                    ],
                    pending: it.pending || (rulePending && cededSummary.length > 0)
                  }));
              }
            }
          }

          if (rulePending && Array.isArray(rule.acceptedBy) && rule.acceptedBy.length > 0) {
            rule.acceptedBy.forEach((acc) => {
              if (!acc || !acc.endDate || acc.endDate !== dateISO) return;
              const candId = Number(acc.elementId);
              if (!candId) return;
              if (candId === el2 && dataDestroca === dateISO) return;
              const candElObj = getElementById(candId);
              const candName = candElObj ? getFirstAndLastName(candElObj.name) : `El.${candId}`;
              const rawAccShift = String(acc.shiftCode2 || '').split('|')[0];
              const accShiftCodes = parseShiftCodesList(rawAccShift);
              if (accShiftCodes.length === 0) return;
              const accShiftDesc = formatShiftCodeAndHoursForUser(rawAccShift);

              if (elId === el1) {
                items = ensureElementHasOwnBaseShiftOnDate(items, elId, dateISO, accShiftCodes[0]);
                items = items.filter((it) => it.code !== 'F');
                accShiftCodes.forEach((scAcc) => {
                  items.push({
                    code: scAcc,
                    swapped: true,
                    isNormalSwap: true,
                    doerEl: e1Obj,
                    ownerEl: candElObj,
                    pending: true,
                    note: `[Por autorizar] Destroca proposta por ${candName} (ref. ${formatDatePT(dataTroca)}): faz ${accShiftDesc}`
                  });
                });
              } else if (elId === candId) {
                accShiftCodes.forEach((scAcc) => {
                  const idx = items.findIndex((it) => it.code === scAcc);
                  if (idx !== -1) items.splice(idx, 1);
                });
                const hasOtherWork = items.some((it) => WORK_SHIFT_CODES.includes(it.code));
                if (!hasOtherWork) {
                  items = [{
                    code: 'F',
                    swapped: false,
                    swapFolga: true,
                    isNormalSwap: true,
                    doerEl: e1Obj,
                    ownerEl: candElObj,
                    swappedShiftCode: accShiftCodes.join('+'),
                    pending: true,
                    note: `[Por autorizar] Folga derivada da destroca proposta (ref. ${formatDatePT(dataTroca)}: ${name1} faz ${accShiftDesc})`
                  }];
                } else {
                  const cededSummary = accShiftCodes.map((scAcc) => ({
                    code: scAcc,
                    sigla: getCustomShiftSigla(scAcc),
                    doerName: e1Obj ? formatElementAbbreviatedName(e1Obj) : 'pendente',
                    pending: true
                  }));
                  items = items
                    .filter((it) => it.code !== 'F')
                    .map((it) => ({
                      ...it,
                      cededNormalSwaps: [
                        ...(Array.isArray(it.cededNormalSwaps) ? it.cededNormalSwaps : []),
                        ...cededSummary
                      ],
                      pending: true
                    }));
                }
              }
            });
          }
        }
      }

      return items;
    }

    function getManualItemsForElement(elementId, dateISO) {
      const manualKey = `${dateISO}|${elementId}`;
      if (appState.manualOverrides && Array.isArray(appState.manualOverrides[manualKey])) {
        const userShifts = getUserShifts();
        return appState.manualOverrides[manualKey]
          .filter((it) => it && (Boolean(userShifts[it.code]) || Boolean(DEFAULT_SHIFTS[it.code])))
          .map((it) => ({ ...it, isManual: true }));
      }
      return null;
    }

    function getRawDayItemsForElement(elementId, dateISO) {
      const manual = getManualItemsForElement(elementId, dateISO);
      if (manual !== null) {
        return manual;
      }
      return getComputedDayItemsForElement(elementId, dateISO);
    }

    function hasNormalSwapOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      return appState.swapRules.some((rule) => {
        if (!isSwapRuleVisibleInCalendar(rule)) return false;
        if (rule.category !== 'normal') return false;
        if (dateISO !== rule.startDate && dateISO !== rule.endDate) return false;
        return Number(rule.el1) === elId || Number(rule.el2) === elId;
      });
    }

    function getDayItemsForElement(elementId, dateISO) {
      const manualToday = getManualItemsForElement(elementId, dateISO);
      const computedToday = getComputedDayItemsForElement(elementId, dateISO);
      const useComputedToday = manualToday === null || hasSwapOverrideOnDate(elementId, dateISO);

      if (!getUserT1Minus1()) {
        return useComputedToday ? computedToday : manualToday;
      }

      let items = [];
      let hadAutoT1RemovedToday = false;
      let shiftedT0ReplacementFolga = null;

      if (!useComputedToday) {
        items = manualToday.map((it) => ({ ...it }));
      } else {
        const removedT0Item = computedToday.find((it) => it.code === 'T0');
        if (removedT0Item && removedT0Item.t0Minus1Folga) {
          shiftedT0ReplacementFolga = { ...removedT0Item.t0Minus1Folga };
        }
        items = computedToday
          .filter((it) => it.code !== 'T0')
          .map((it) => {
            if (it.swapFolga && String(it.swappedShiftCode || '').toUpperCase() === 'T0') {
              return { code: 'F', swapped: false, note: '' };
            }
            return { ...it };
          });
        if (removedT0Item) {
          hadAutoT1RemovedToday = true;
        }
      }

      const nextDateISO = addDaysISO(dateISO, 1);
      const manualNext = getManualItemsForElement(elementId, nextDateISO);
      const nextUseComputed = manualNext === null || hasSwapOverrideOnDate(elementId, nextDateISO);
      const computedNextItems = !nextUseComputed ? [] : getComputedDayItemsForElement(elementId, nextDateISO);
      const nextAutoT1Items = computedNextItems.filter((it) => it.code === 'T0');
      const nextShiftedT0SwapFolgaItems = computedNextItems.filter(
        (it) => it.swapFolga && String(it.swappedShiftCode || '').toUpperCase() === 'T0'
      );

      if (nextAutoT1Items.length > 0) {
        if (useComputedToday) {
          items = items.filter((it) => it.code !== 'F' || Boolean(it.swapFolga));
        }
        nextAutoT1Items.forEach((t1It) => {
          const baseNote = t1It.note ? `${t1It.note} • ` : '';
          const t0Sig = getCustomShiftSigla('T0');
          items.push({
            ...t1It,
            isShiftedT1: true,
            note: `${baseNote}${t0Sig} antecipado do dia ${formatDatePT(nextDateISO)} (${t0Sig}-1)`
          });
        });
      } else if (nextShiftedT0SwapFolgaItems.length > 0 && useComputedToday) {
        const hasWorkToday = items.some((it) => WORK_SHIFT_CODES.includes(it.code));
        if (!hasWorkToday) {
          const sf = nextShiftedT0SwapFolgaItems[0];
          const baseNote = sf.note ? `${sf.note} • ` : '';
          const t0Sig = getCustomShiftSigla('T0');
          items = [{
            ...sf,
            isShiftedT1Folga: true,
            note: `${baseNote}${t0Sig} antecipado do dia ${formatDatePT(nextDateISO)} (${t0Sig}-1)`
          }];
        }
      } else if (hadAutoT1RemovedToday && items.length === 0) {
        if (shiftedT0ReplacementFolga) {
          items = [shiftedT0ReplacementFolga];
        } else {
          const t0Sig = getCustomShiftSigla('T0');
          items = [{ code: 'F', swapped: false, note: `${t0Sig} antecipado para o dia anterior (${t0Sig}-1)` }];
        }
      }

      return items;
    }

    function getSwapPartnersOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      const partnerIds = new Set();

      for (const rule of appState.swapRules) {
        if (!isSwapRuleVisibleInCalendar(rule)) continue;
        if (rule.category === 'normal') {
          const e1 = Number(rule.el1);
          const e2 = Number(rule.el2);
          const t0M1 = getUserT1Minus1();
          const c1 = String(rule.shiftCode1 || rule.shiftCode || '').split('|')[0].toUpperCase();
          const c2 = String(rule.shiftCode2 || rule.shiftCode || '').split('|')[0].toUpperCase();
          const effStart = (t0M1 && c1 === 'T0' && rule.startDate) ? addDaysISO(rule.startDate, -1) : rule.startDate;
          const effEnd = (t0M1 && c2 === 'T0' && rule.endDate) ? addDaysISO(rule.endDate, -1) : rule.endDate;

          if (dateISO === effStart || dateISO === effEnd || dateISO === rule.startDate || dateISO === rule.endDate) {
            if (e1 === elId && e2 && e2 !== elId) partnerIds.add(e2);
            if (e2 === elId && e1 && e1 !== elId) partnerIds.add(e1);
          }
          if (isSwapRulePending(rule) && Array.isArray(rule.acceptedBy)) {
            rule.acceptedBy.forEach((acc) => {
              if (!acc || !acc.endDate) return;
              const accC = String(acc.shiftCode2 || '').split('|')[0].toUpperCase();
              const effAccEnd = (t0M1 && accC === 'T0') ? addDaysISO(acc.endDate, -1) : acc.endDate;
              if (acc.endDate === dateISO || effAccEnd === dateISO) {
                const cid = Number(acc.elementId);
                if (e1 === elId && cid && cid !== elId) partnerIds.add(cid);
                if (cid === elId && e1 && e1 !== elId) partnerIds.add(e1);
              }
            });
          }
        } else if (rule.category === 'certas') {
          if (dateISO < rule.startDate || dateISO > rule.endDate) continue;
          const trio = [Number(rule.elA), Number(rule.elB), Number(rule.elC)];
          if (trio.includes(elId)) {
            trio.forEach((id) => {
              if (id !== elId) partnerIds.add(id);
            });
          }
        }
      }

      const ordered = [];
      const mainEl = getElementById(elId);
      if (mainEl) ordered.push(mainEl);
      appState.elements.forEach((el) => {
        if (Number(el.id) !== elId && partnerIds.has(Number(el.id))) {
          ordered.push(el);
        }
      });
      return ordered;
    }

    function getNote(dateISO, elementId, shiftKey = '') {
      const u = getUserNotePrefix();
      if (shiftKey) {
        const specific = appState.notes[`${u}${dateISO}|${elementId}|${shiftKey}`];
        if (specific !== undefined && specific !== '') return specific;
      }
      return appState.notes[`${u}${dateISO}|${elementId}`] || '';
    }

    function getShiftNoteOnly(dateISO, elementId, shiftKey) {
      const u = getUserNotePrefix();
      return appState.notes[`${u}${dateISO}|${elementId}|${shiftKey}`] || '';
    }

    function snapshotCalendarDiffState(state = appState) {
      return {
        manualOverrides: JSON.parse(JSON.stringify((state && state.manualOverrides) || {})),
        notes: JSON.parse(JSON.stringify((state && state.notes) || {})),
        swapRules: JSON.parse(JSON.stringify((state && state.swapRules) || [])),
        schedules: JSON.parse(JSON.stringify((state && state.schedules) || [])),
        t1Minus1: Boolean(state && state.t1Minus1)
      };
    }

    function collectChangedDates(prevState, nextState) {
      if (!prevState || !nextState) return null;

      const prevRules = JSON.stringify(prevState.swapRules || []);
      const nextRules = JSON.stringify(nextState.swapRules || []);
      const prevSch = JSON.stringify(prevState.schedules || []);
      const nextSch = JSON.stringify(nextState.schedules || []);

      if (
        prevRules !== nextRules ||
        prevSch !== nextSch ||
        Boolean(prevState.t1Minus1) !== Boolean(nextState.t1Minus1)
      ) {
        return null;
      }

      const changed = new Set();

      const diffMaps = (a = {}, b = {}) => {
        const mapA = a && typeof a === 'object' ? a : {};
        const mapB = b && typeof b === 'object' ? b : {};
        const keys = new Set([...Object.keys(mapA), ...Object.keys(mapB)]);

        keys.forEach((k) => {
          if (JSON.stringify(mapA[k]) !== JSON.stringify(mapB[k])) {
            const parts = String(k).split('|');
            const dateISO = /^\d{4}-\d{2}-\d{2}$/.test(parts[0]) ? parts[0] : (parts[1] || '');
            if (/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
              changed.add(dateISO);
            }
          }
        });
      };

      diffMaps(prevState.manualOverrides, nextState.manualOverrides);
      diffMaps(prevState.notes, nextState.notes);

      return changed;
    }

    function applyIncrementalCalendarUpdate(changedDates) {
      if (!(changedDates instanceof Set) || changedDates.size === 0) return false;

      const scrollContainer = document.getElementById('calendarScrollContainer');
      const prevScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;

      if (appState.viewMode === 'month') {
        const container = document.getElementById('monthContinuousView');
        if (!container) return false;

        const monthCache = new Map();
        let updatedAny = false;

        changedDates.forEach((dateISO) => {
          const [yStr, mStr] = dateISO.split('-');
          const year = Number(yStr);
          const monthIndex = Number(mStr) - 1;
          const monthKey = `${year}-${monthIndex}`;

          const monthBlock = container.querySelector(
            `.month-block[data-year="${year}"][data-month="${monthIndex}"]`
          );
          if (!monthBlock) return;

          const oldBtn = monthBlock.querySelector(`button[data-date="${CSS.escape(dateISO)}"]`);
          if (!oldBtn) return;

          if (!monthCache.has(monthKey)) {
            monthCache.set(monthKey, buildMonthBlock(year, monthIndex));
          }
          const freshMonth = monthCache.get(monthKey);
          const newBtn = freshMonth.querySelector(`button[data-date="${CSS.escape(dateISO)}"]`);

          if (newBtn) {
            oldBtn.replaceWith(newBtn);
            updatedAny = true;
          }
        });

        if (scrollContainer) scrollContainer.scrollTop = prevScrollTop;
        return updatedAny;
      }

      if (appState.viewMode === 'week') {
        const container = document.getElementById('weekViewContainer');
        if (!container) return false;

        const activeEl = document.activeElement;
        const affectedMondays = new Set();
        let updatedAny = false;

        changedDates.forEach((dateISO) => {
          const dayCard = container.querySelector(`.week-day-card[data-date="${CSS.escape(dateISO)}"]`);
          if (!dayCard) return;
          if (activeEl && dayCard.contains(activeEl) && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
            return;
          }
          const weekBlock = dayCard.closest('.week-block');
          if (weekBlock && weekBlock.dataset.monday) {
            affectedMondays.add(weekBlock.dataset.monday);
          }
        });

        affectedMondays.forEach((mondayISO) => {
          const oldWeek = container.querySelector(`.week-block[data-monday="${CSS.escape(mondayISO)}"]`);
          if (!oldWeek) return;
          oldWeek.replaceWith(buildWeekBlock(mondayISO));
          updatedAny = true;
        });

        if (scrollContainer) scrollContainer.scrollTop = prevScrollTop;
        return updatedAny;
      }

      if (appState.viewMode === 'day') {
        const container = document.getElementById('dayViewContainer');
        if (!container) return false;

        const activeEl = document.activeElement;
        let updatedAny = false;

        changedDates.forEach((dateISO) => {
          const oldBlock = container.querySelector(`.day-block[data-date="${CSS.escape(dateISO)}"]`);
          if (!oldBlock) return;

          if (activeEl && oldBlock.contains(activeEl) && activeEl.tagName === 'INPUT') {
            return;
          }

          oldBlock.replaceWith(buildDayBlock(dateISO));
          updatedAny = true;
        });

        if (scrollContainer) scrollContainer.scrollTop = prevScrollTop;
        return updatedAny;
      }

      return false;
    }

    function applyCalendarUpdateAfterDiff(prevSnap) {
      const changed = collectChangedDates(prevSnap, appState);
      if (changed === null || !applyIncrementalCalendarUpdate(changed)) {
        renderActiveView();
      }
    }

    function setNote(dateISO, elementId, text, shiftKey = '') {
      const myUid = getCurrentUserId();
      if (!myUid || Number(elementId) !== Number(myUid)) {
        showToast('Só pode registar observações nos seus próprios turnos.');
        return;
      }
      const prevSnap = snapshotCalendarDiffState(appState);
      const u = getUserNotePrefix();
      const key = shiftKey ? `${u}${dateISO}|${elementId}|${shiftKey}` : `${u}${dateISO}|${elementId}`;
      const clean = (text || '').trim();
      if (clean) {
        appState.notes[key] = clean;
      } else {
        delete appState.notes[key];
      }
      if (shiftKey && appState.notes[`${u}${dateISO}|${elementId}`]) {
        delete appState.notes[`${u}${dateISO}|${elementId}`];
      }
      saveState();
      applyCalendarUpdateAfterDiff(prevSnap);
    }

    function hasAnyNoteForElementOnDate(dateISO, elementId) {
      const prefix = `${getUserNotePrefix()}${dateISO}|${elementId}`;
      return Object.keys(appState.notes || {}).some(
        (k) => (k === prefix || k.startsWith(`${prefix}|`)) && Boolean(appState.notes[k])
      );
    }

    function hasNoteForShiftItem(dateISO, elementId, item, itemIndex = 0) {
      const uid = getCurrentUserId();
      if (!uid || Number(elementId) !== Number(uid) || !item) return false;
      const notesObj = appState.notes || {};
      const prefix = `${getUserNotePrefix()}${dateISO}|${elementId}`;
      const specificKey = `${prefix}|${item.code}_${itemIndex}`;
      if (Boolean(notesObj[specificKey])) return true;

      const hasAnySpecificOnDay = Object.keys(notesObj).some(
        (k) => k.startsWith(`${prefix}|`) && Boolean(notesObj[k])
      );
      if (!hasAnySpecificOnDay && itemIndex === 0 && Boolean(notesObj[prefix])) {
        return true;
      }
      return false;
    }

    /* ==================== DIÁLOGO INTERATIVO DE ESCOLHAS ==================== */

    function openChoiceDialog({ title, text, inputLabel = null, inputDefault = '', buttons = [] }) {
      const dlg = document.getElementById('choiceDialog');
      document.getElementById('choiceTitle').textContent = title;
      document.getElementById('choiceText').textContent = text;

      const extraWrap = document.getElementById('choiceExtraField');
      const inp = document.getElementById('choiceInput');
      if (inputLabel) {
        document.getElementById('choiceInputLabel').textContent = inputLabel;
        inp.value = inputDefault;
        extraWrap.classList.remove('hidden');
      } else {
        extraWrap.classList.add('hidden');
      }

      const btnWrap = document.getElementById('choiceButtons');
      btnWrap.innerHTML = '';
      buttons.forEach((b) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = b.label;
        btn.className = b.className || 'flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs';
        btn.addEventListener('click', () => {
          const val = inp.value.trim();
          const shouldClose = b.onClick ? b.onClick(val) !== false : true;
          if (shouldClose) dlg.classList.add('hidden');
        });
        btnWrap.appendChild(btn);
      });

      dlg.classList.remove('hidden');
    }

    /* ==================== DETEÇÃO DE CLIQUE PROLONGADO (LONG PRESS) ==================== */

    function attachPressHandlers(element, onShortClick, onLongPress) {
      let pressTimer = null;
      let longPressTriggered = false;
      let startX = 0;
      let startY = 0;

      const cancelPress = () => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };

      element.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        longPressTriggered = false;
        startX = e.clientX;
        startY = e.clientY;
        cancelPress();
        pressTimer = setTimeout(() => {
          longPressTriggered = true;
          if (navigator.vibrate) {
            try { navigator.vibrate(25); } catch (err) {}
          }
          onLongPress();
        }, 520);
      });

      element.addEventListener('pointermove', (e) => {
        if (!pressTimer) return;
        if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) {
          cancelPress();
        }
      });

      element.addEventListener('pointerup', () => cancelPress());
      element.addEventListener('pointercancel', cancelPress);
      element.addEventListener('pointerleave', cancelPress);
      element.addEventListener('contextmenu', (e) => e.preventDefault());

      element.addEventListener('click', (e) => {
        if (longPressTriggered) {
          e.preventDefault();
          e.stopPropagation();
          longPressTriggered = false;
          return;
        }
        onShortClick(e);
      });
    }

    /* ==================== CRITÉRIOS DE TROCAS NORMAIS ==================== */

    const NORMAL_SWAP_ALLOWED_EXISTING_SHIFTS = {
      T0: ['T1', 'T2', 'T3'],
      T1: ['T0', 'T3'],
      T2: ['T0'],
      T3: ['T0', 'T1']
    };

    function hasPendingSwapRequestOnDate(elementId, dateISO) {
      const elId = Number(elementId);
      if (!elId || !dateISO) return false;
      return appState.swapRules.some((r) => {
        if (!r || r.status !== 'pending') return false;
        if (r.startDate !== dateISO) return false;
        if (r.category === 'normal' && Number(r.el1) === elId) return true;
        if (Number(r.requestedBy) === elId) return true;
        return false;
      });
    }

    function getElementDayStatusForNormalSwap(elementId, dateISO) {
      const elId = Number(elementId);
      if (!elId || !dateISO) return { valid: false, reason: 'missing' };

      const abs = getAbsenceScheduleOnDate(elId, dateISO);
      if (abs && (abs.code === 'FER' || abs.code === 'FLT')) {
        return { valid: false, reason: abs.code };
      }

      const items = getRawDayItemsForElement(elId, dateISO);
      if (!items || items.length === 0) {
        return { valid: false, reason: 'no_schedule' };
      }

      if (items.some((it) => it.code === 'FER' || it.code === 'FLT')) {
        return { valid: false, reason: 'absence' };
      }

      const workShifts = items.filter((it) => WORK_SHIFT_CODES.includes(it.code));
      const isFolga = workShifts.length === 0 && items.some((it) => String(it.code || '').toUpperCase() === 'F');

      return {
        valid: true,
        isFolga,
        workShifts
      };
    }

    function hasT0ShiftOnDate(elementId, dateISO) {
      const st = getElementDayStatusForNormalSwap(elementId, dateISO);
      if (!st.valid || !st.workShifts) return false;
      return st.workShifts.some((w) => String(w.code || '').trim().toUpperCase() === 'T0');
    }

    function getShiftCodesSignature(workShifts) {
      if (!Array.isArray(workShifts) || workShifts.length === 0) return '';
      return workShifts
        .map((w) => String(w.code || '').trim().toUpperCase())
        .filter((c) => WORK_SHIFT_CODES.includes(c))
        .sort()
        .join('+');
    }

    function hasSameDoubleShiftPatternInOtherDays(elementId, requiredSignature, excludeDateISO = '') {
      const elId = Number(elementId);
      if (!elId || !requiredSignature) return false;
      const baseStart = excludeDateISO || formatDateISO(new Date());
      for (let offset = -35; offset <= 90; offset++) {
        const dISO = addDaysISO(baseStart, offset);
        if (excludeDateISO && dISO === excludeDateISO) continue;
        const st = getElementDayStatusForNormalSwap(elId, dISO);
        if (st.valid && !st.isFolga && st.workShifts && st.workShifts.length >= 2) {
          if (getShiftCodesSignature(st.workShifts) === requiredSignature) {
            return true;
          }
        }
      }
      return false;
    }

    function canElementCoverDoubleShiftOnDate(coverElId, targetShiftsList, dateISO) {
      const targetSig = [...targetShiftsList].map((c) => String(c).trim().toUpperCase()).sort().join('+');
      if (!targetSig || targetShiftsList.length < 2) return false;

      const status = getElementDayStatusForNormalSwap(coverElId, dateISO);
      if (!status.valid || !status.isFolga) return false;

      if (hasT0ShiftOnDate(coverElId, addDaysISO(dateISO, -1))) return false;
      if (hasT0ShiftOnDate(coverElId, addDaysISO(dateISO, 1))) return false;

      return true;
    }

    function canElementCoverShiftOnDate(coverElId, targetShiftCode, dateISO) {
      const targetList = parseShiftCodesList(targetShiftCode);
      if (targetList.length === 0) return false;

      if (targetList.length >= 2) {
        return canElementCoverDoubleShiftOnDate(coverElId, targetList, dateISO);
      }

      const target = targetList[0];
      const allowedExisting = NORMAL_SWAP_ALLOWED_EXISTING_SHIFTS[target];
      if (!allowedExisting) return false;

      const status = getElementDayStatusForNormalSwap(coverElId, dateISO);
      if (!status.valid) return false;
      if (status.isFolga) return true;
      if (!status.workShifts || status.workShifts.length === 0) return false;

      if (status.workShifts.length >= 2) return false;

      return status.workShifts.every((it) => allowedExisting.includes(String(it.code || '').trim().toUpperCase()));
    }

    function isDayEligibleForQuickNormalSwap(elementId, dateISO) {
      const status = getElementDayStatusForNormalSwap(elementId, dateISO);
      return Boolean(status.valid && !status.isFolga && status.workShifts && status.workShifts.length > 0);
    }

    function getEligibleNormalSwapCoveringElements(requesterElId, requesterShiftCode, dataTroca, dataDestroca = '') {
      const reqId = Number(requesterElId);
      if (!reqId || !requesterShiftCode || !dataTroca) return [];

      const reqShiftsList = parseShiftCodesList(requesterShiftCode);
      const isDoubleSwap = reqShiftsList.length >= 2;
      const requiredDoubleSig = isDoubleSwap
        ? [...reqShiftsList].sort().join('+')
        : '';

      return getAllOrderedElements().filter((el) => {
        const candId = Number(el.id);
        if (candId === reqId) return false;

        if (isDoubleSwap) {
          if (!canElementCoverDoubleShiftOnDate(candId, reqShiftsList, dataTroca)) {
            return false;
          }
          if (!hasSameDoubleShiftPatternInOtherDays(candId, requiredDoubleSig, dataTroca)) {
            return false;
          }
          if (dataDestroca) {
            if (dataDestroca <= dataTroca) return false;
            const candDestStatus = getElementDayStatusForNormalSwap(candId, dataDestroca);
            if (!candDestStatus.valid || candDestStatus.isFolga || !candDestStatus.workShifts || candDestStatus.workShifts.length < 2) {
              return false;
            }
            if (getShiftCodesSignature(candDestStatus.workShifts) !== requiredDoubleSig) {
              return false;
            }
            if (!canElementCoverDoubleShiftOnDate(reqId, reqShiftsList, dataDestroca)) {
              return false;
            }
          }
          return true;
        }

        if (!canElementCoverShiftOnDate(candId, requesterShiftCode, dataTroca)) {
          return false;
        }

        if (dataDestroca) {
          if (dataDestroca === dataTroca) {
            const candWork = getWorkShiftsForElementOnDate(candId, dataDestroca);
            if (candWork.length === 0) return false;
            const reqStatus = getElementDayStatusForNormalSwap(reqId, dataDestroca);
            if (!reqStatus.valid || reqStatus.workShifts.length >= 2) return false;
            return candWork.some((it) => {
              const allowed = NORMAL_SWAP_ALLOWED_EXISTING_SHIFTS[String(it.code || '').toUpperCase()];
              if (!allowed) return false;
              return reqStatus.workShifts.every((rw) => allowed.includes(String(rw.code || '').toUpperCase()));
            });
          } else {
            const candDestrocaStatus = getElementDayStatusForNormalSwap(candId, dataDestroca);
            if (!candDestrocaStatus.valid || candDestrocaStatus.isFolga || candDestrocaStatus.workShifts.length === 0) {
              return false;
            }
            return candDestrocaStatus.workShifts.some((it) => canElementCoverShiftOnDate(reqId, it.code, dataDestroca));
          }
        }

        return true;
      });
    }

    function getEligibleDestrocaShiftsForSwap(requesterElId, coveringElId, dataTroca, dataDestroca, requesterShiftCode = '') {
      const reqId = Number(requesterElId);
      const covId = Number(coveringElId);
      if (!reqId || !covId || !dataDestroca) return [];
      if (dataTroca && dataDestroca <= dataTroca) return [];

      const reqShiftsList = parseShiftCodesList(requesterShiftCode);
      if (reqShiftsList.length >= 2) {
        const requiredSig = [...reqShiftsList].sort().join('+');
        const covStatus = getElementDayStatusForNormalSwap(covId, dataDestroca);
        if (!covStatus.valid || covStatus.isFolga || !covStatus.workShifts || covStatus.workShifts.length < 2) {
          return [];
        }
        if (getShiftCodesSignature(covStatus.workShifts) !== requiredSig) {
          return [];
        }
        if (!canElementCoverDoubleShiftOnDate(reqId, reqShiftsList, dataDestroca)) {
          return [];
        }
        const orderedCodes = covStatus.workShifts.map((w) => String(w.code || '').trim().toUpperCase());
        return [{ code: orderedCodes.join('+'), isDouble: true }];
      }

      const covStatus = getElementDayStatusForNormalSwap(covId, dataDestroca);
      if (!covStatus.valid || covStatus.isFolga || !covStatus.workShifts || covStatus.workShifts.length === 0) {
        return [];
      }

      return covStatus.workShifts.filter((it) => {
        const shiftCode = String(it.code || '').toUpperCase();
        return canElementCoverShiftOnDate(reqId, shiftCode, dataDestroca);
      });
    }

    function renderEligibleTargetChecklistHTML(eligibleEls, selectedIdsSet, searchQuery = '') {
      const q = String(searchQuery || '').trim().toLowerCase();
      const filtered = q
        ? eligibleEls.filter((el) => {
            const hay = `${el.scaleNum || ''} ${el.name || ''} ${el.scaleName || ''}`.toLowerCase();
            return hay.includes(q);
          })
        : eligibleEls;

      if (eligibleEls.length === 0) {
        return `<p class="text-[11px] text-slate-400 text-center py-2">Sem elementos elegíveis pelos critérios para este turno.</p>`;
      }
      if (filtered.length === 0) {
        return `<p class="text-[11px] text-slate-400 text-center py-2">Nenhum elemento elegível corresponde à pesquisa.</p>`;
      }

      return filtered.map((el) => {
        const idNum = Number(el.id);
        const checked = selectedIdsSet.has(idNum);
        const dataTroca = el._previewDateISO || '';
        let statusTag = '';
        if (dataTroca) {
          const st = getElementDayStatusForNormalSwap(idNum, dataTroca);
          statusTag = st.isFolga
            ? 'Folga'
            : (st.workShifts || []).map((w) => getShiftConfig(w.code).code).join('+');
        }
        return `
          <label class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border cursor-pointer transition ${checked ? 'bg-sky-600/20 border-sky-400/60 text-white' : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-900'}">
            <span class="flex items-center gap-2 min-w-0">
              <input type="checkbox" value="${idNum}" ${checked ? 'checked' : ''} class="target-el-checkbox w-4 h-4 rounded accent-sky-400 cursor-pointer shrink-0" />
              <span class="text-xs font-semibold truncate">${formatElementShortLabel(el)}</span>
            </span>
            ${statusTag ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">${statusTag}</span>` : ''}
          </label>
        `;
      }).join('');
    }
/* ==================== COMPATIBILIDADE TROCAS CERTAS, TROCAS NORMAIS E TURNOS AVULSOS ==================== */

    const CONSECUTIVE_ALLOWED_PAIRS = {
      T0: new Set(['T1', 'T2', 'T3']),
      T1: new Set(['T3']),
      T2: new Set(['T0']),
      T3: new Set(['T0', 'T1'])
    };

    function areTwoWorkShiftsCompatible(codeA, codeB) {
      const a = String(codeA || '').trim().toUpperCase();
      const b = String(codeB || '').trim().toUpperCase();
      if (!WORK_SHIFT_CODES.includes(a) || !WORK_SHIFT_CODES.includes(b)) return false;
      if (a === b) return false;
      const setA = CONSECUTIVE_ALLOWED_PAIRS[a];
      const setB = CONSECUTIVE_ALLOWED_PAIRS[b];
      return Boolean((setA && setA.has(b)) || (setB && setB.has(a)));
    }

    function wouldCauseThreeConsecutiveShifts(elementId, dateISO, candidateCodesList) {
      const elId = Number(elementId);
      const codes = (candidateCodesList || []).map((c) => String(c).trim().toUpperCase()).filter((c) => WORK_SHIFT_CODES.includes(c));
      if (codes.length >= 3) return true;
      if (codes.length === 0) return false;

      if (codes.length === 2) {
        const [x, y] = codes;
        if (!areTwoWorkShiftsCompatible(x, y)) return true;
      }

      const prevDate = addDaysISO(dateISO, -1);
      const nextDate = addDaysISO(dateISO, 1);

      const getSimpleWorkOnAdj = (dISO) => {
        const manual = getManualItemsForElement(elId, dISO);
        if (manual !== null) {
          return manual.map((it) => String(it.code || '').trim().toUpperCase()).filter((c) => WORK_SHIFT_CODES.includes(c));
        }
        const base = getEffectiveBaseShift(elId, dISO);
        if (base && WORK_SHIFT_CODES.includes(base)) return [base];
        return [];
      };

      const prevWork = getSimpleWorkOnAdj(prevDate);
      const nextWork = getSimpleWorkOnAdj(nextDate);

      const hasT0 = codes.includes('T0');
      const hasT1 = codes.includes('T1');
      const hasT2 = codes.includes('T2');
      const hasT3 = codes.includes('T3');

      if (hasT0 && hasT1 && hasT3) return true;
      if (hasT1 && hasT2 && hasT3) return true;
      if (prevWork.includes('T3') && hasT0 && hasT1) return true;
      if (prevWork.includes('T2') && prevWork.includes('T3') && hasT0) return true;
      if (hasT3 && nextWork.includes('T0') && nextWork.includes('T1')) return true;
      if (hasT2 && hasT3 && nextWork.includes('T0')) return true;

      return false;
    }

    function isManualAvulsoCompatibleWithCertas(elementId, dateISO, manualItemsList) {
      const elId = Number(elementId);
      const activeCertas = (appState.swapRules || []).filter((r) =>
        r && r.category === 'certas' && isSwapRuleVisibleInCalendar(r) &&
        dateISO >= r.startDate && dateISO <= r.endDate &&
        [Number(r.elA), Number(r.elB), Number(r.elC)].includes(elId)
      );
      if (activeCertas.length === 0) return true;

      const codes = (manualItemsList || []).map((it) => String(it.code || '').trim().toUpperCase());
      const hasFolga = codes.includes('F');
      const workCodes = codes.filter((c) => WORK_SHIFT_CODES.includes(c));

      if (hasFolga && workCodes.length === 0) return true;

      if (wouldCauseThreeConsecutiveShifts(elId, dateISO, workCodes)) return false;

      let certasItems = [];
      const baseCode = getEffectiveBaseShift(elId, dateISO);
      certasItems = baseCode ? [{ code: baseCode, swapped: false, note: '' }] : [];
      for (const r of activeCertas) {
        certasItems = applyCertaRuleToItems(r, elId, dateISO, certasItems);
      }
      const certasWork = certasItems.map((it) => String(it.code || '').trim().toUpperCase()).filter((c) => WORK_SHIFT_CODES.includes(c));

      for (const wCode of workCodes) {
        for (const cCode of certasWork) {
          if (wCode !== cCode && !areTwoWorkShiftsCompatible(wCode, cCode)) {
            return false;
          }
        }
      }

      const combinedWork = Array.from(new Set([...workCodes, ...certasWork]));
      if (combinedWork.length >= 3) return false;
      if (combinedWork.length === 2 && !areTwoWorkShiftsCompatible(combinedWork[0], combinedWork[1])) {
        return false;
      }

      return true;
    }

    function inspectNormalSwapsAgainstCertasRange(startDate, endDate, trioIdsSet, subType, elevador) {
      const conflicts = [];
      const compatible = [];

      const is12 = subType === '1_2';
      const allowedNonConflictingCodes = is12 ? new Set(['T0', 'T1']) : new Set(['T1', 'T2']);

      (appState.swapRules || []).forEach((rule) => {
        if (!rule || rule.category !== 'normal' || rule.status === 'rejected') return;

        const involved = [];
        if (Number(rule.el1) > 0 && trioIdsSet.has(Number(rule.el1))) involved.push(Number(rule.el1));
        if (Number(rule.el2) > 0 && trioIdsSet.has(Number(rule.el2))) involved.push(Number(rule.el2));
        if (Array.isArray(rule.targetIds)) {
          rule.targetIds.forEach((tid) => {
            const n = Number(tid);
            if (n > 0 && trioIdsSet.has(n) && !involved.includes(n)) involved.push(n);
          });
        }
        if (involved.length === 0) return;

        const datesToCheck = [];
        if (rule.startDate && rule.startDate >= startDate && rule.startDate <= endDate) {
          datesToCheck.push({ dateISO: rule.startDate, shiftRaw: rule.shiftCode1 || rule.shiftCode || '', kind: 'Troca' });
        }
        if (rule.endDate && rule.endDate >= startDate && rule.endDate <= endDate) {
          datesToCheck.push({ dateISO: rule.endDate, shiftRaw: rule.shiftCode2 || rule.shiftCode || '', kind: 'Destroca' });
        }
        if (Array.isArray(rule.acceptedBy)) {
          rule.acceptedBy.forEach((acc) => {
            if (acc && acc.endDate && acc.endDate >= startDate && acc.endDate <= endDate) {
              datesToCheck.push({ dateISO: acc.endDate, shiftRaw: acc.shiftCode2 || '', kind: 'Destroca' });
            }
          });
        }

        if (datesToCheck.length === 0) return;

        datesToCheck.forEach((dtInfo) => {
          const codes = parseShiftCodesList(dtInfo.shiftRaw);
          const allAllowed = codes.length > 0 && codes.every((c) => allowedNonConflictingCodes.has(c));
          const namesStr = involved.map((id) => formatElementShortLabel(getElementById(id) || { id, name: `El.${id}` })).join(', ');
          const shiftsStr = codes.map((c) => getShiftConfig(c).code).join('+') || 'Turno';

          const entry = {
            ruleId: rule.id,
            dateISO: dtInfo.dateISO,
            kind: dtInfo.kind,
            shiftsStr,
            elementIds: involved,
            elementsStr: namesStr
          };

          if (allAllowed) {
            compatible.push(entry);
          } else {
            conflicts.push(entry);
          }
        });
      });

      return { conflicts, compatible };
    }
