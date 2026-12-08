/* Turnos EP — v8_16_27 */
/* ==================== VISTAS DO CALENDÁRIO (MÊS, SEMANA, DIA) E SINCRONIZAÇÃO DE INTERFACE ==================== */
    let renderedMonths = [];
    let renderedWeeks = [];
    let renderedDays = [];

    /* ==================== RENDERIZAÇÃO DE BADGES E LINHAS DE ELEMENTO ==================== */

    function getAdaptiveNoteBadgeStyle() {
      const bg = getUserAppBgColor();
      if (isHexColorLight(bg)) {
        return {
          bg: '#1e1b4b',
          color: '#ffffff',
          border: '#f59e0b'
        };
      }
      return {
        bg: '#fbbf24',
        color: '#0f172a',
        border: '#fef3c7'
      };
    }

    function renderShiftNotePillHTML(hasNote, compact = false) {
      if (!hasNote) return '';
      const st = getAdaptiveNoteBadgeStyle();
      const cls = compact
        ? 'inline-flex items-center justify-center w-3.5 h-3.5 rounded text-[8px] font-black leading-none shrink-0 shadow-xs'
        : 'inline-flex items-center justify-center w-4 h-4 rounded text-[9px] font-black leading-none shrink-0 shadow-xs';
      return `<span title="Este turno tem nota" class="${cls}" style="background-color:${st.bg};color:${st.color};border:1px solid ${st.border};">📝</span>`;
    }

    function getSwapBadgeClass(item) {
      if (!item) return '';
      if (item.isCededNormalCard) {
        return item.pending ? 'swap-ceded-pending-card' : 'swap-ceded-card';
      }
      if (item.pending) {
        return (item.swapFolga && item.isNormalSwap) ? 'swap-normal-folga-pending-badge' : 'swap-pending-badge';
      }
      if (item.swapped) return item.isNormalSwap ? 'swap-circle-badge swap-normal-badge' : 'swap-circle-badge';
      if (item.swapFolga) return item.isNormalSwap ? 'swap-folga-badge swap-normal-folga-badge' : 'swap-folga-badge';
      return '';
    }

    function formatCededNormalCardText(item, fullScale = false) {
      if (!item || !item.isCededNormalCard) return '';
      const doerShort = item.doerEl
        ? (fullScale ? formatElementFirstLastAndScale(item.doerEl) : formatElementAbbreviatedName(item.doerEl))
        : (item.pending ? 'Pendente' : '');
      const sig = item.cededSigla || getCustomShiftSigla(item.code);
      if (doerShort) return `Faz ${doerShort} [${sig}]`;
      return `Pendente [${sig}]`;
    }

    function createShiftBadgeHTML(item, sizeMode = 'normal', hasNote = false) {
      const cfg = getShiftConfig(item.code);
      const swapClass = getSwapBadgeClass(item);
      let sizeClass = 'text-xs px-2 py-0.5 leading-tight';

      if (sizeMode === 'compact' || sizeMode === true) {
        sizeClass = 'text-[10px] px-1.5 py-0.5 leading-tight';
      } else if (sizeMode === 'individual-wide') {
        sizeClass = 'w-full text-sm sm:text-base py-2 px-1 leading-none tracking-wide rounded-lg shadow-xs';
      }

      const isCompact = sizeMode === 'compact' || sizeMode === true || sizeMode === 'individual-wide';
      const notePill = renderShiftNotePillHTML(hasNote, isCompact);

      if (sizeMode === 'individual-wide') {
        return `<span class="relative inline-flex items-center justify-center font-extrabold rounded-md ${sizeClass} ${swapClass}"
          style="background-color:${cfg.bg};color:${cfg.text};"><span class="truncate ${hasNote ? 'pr-3.5' : ''}">${cfg.code}</span>${hasNote ? `<span class="absolute right-1 top-1/2 -translate-y-1/2">${notePill}</span>` : ''}</span>`;
      }

      return `<span class="inline-flex items-center justify-between gap-1 font-extrabold rounded-md ${sizeClass} ${swapClass}"
        style="background-color:${cfg.bg};color:${cfg.text};"><span>${cfg.code}</span>${notePill}</span>`;
    }

    function getShiftSortRank(code, includeFolga = false) {
      const c = String(code || '').trim().toUpperCase();
      if (c === 'FER' || c === 'FÉRIAS' || c === 'FERIAS') {
        return includeFolga ? 5 : 4;
      }
      if (c === 'FLT' || c === 'FALTA') {
        return includeFolga ? 6 : 5;
      }
      if (c === 'F' || c === 'FOLGA') {
        return includeFolga ? 4 : -1;
      }
      const order = getUserT1Minus1() ? ['T1', 'T2', 'T3', 'T0'] : ['T0', 'T1', 'T2', 'T3'];
      const idx = order.indexOf(c);
      if (idx !== -1) return idx;
      return -1;
    }

    function getBestRankForItems(items, includeFolga = false) {
      let best = Infinity;
      for (const it of items) {
        const r = getShiftSortRank(it.code, includeFolga);
        if (r !== -1 && r < best) {
          best = r;
        }
      }
      return best === Infinity ? -1 : best;
    }

    function getOrderedElementsForTodos(dateISO) {
      const enriched = [];
      for (const el of appState.elements) {
        const items = getDayItemsForElement(el.id, dateISO);
        if (!items || items.length === 0) continue;
        // Não mostrar elementos de folga
        const nonRestItems = items.filter((it) => {
          const c = String(it.code || '').toUpperCase();
          return c !== 'F' && c !== 'FOLGA';
        });
        if (nonRestItems.length === 0) continue;

        const rank = getBestRankForItems(nonRestItems, false);
        if (rank === -1) continue;

        enriched.push({ el, items: nonRestItems, rank });
      }

      enriched.sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        return compareScaleNumbers(a.el, b.el);
      });

      return enriched;
    }

    function formatElementScaleNameOnly(el) {
      if (!el) return '';
      if (el.scaleName && String(el.scaleName).trim()) return String(el.scaleName).trim();
      return getFirstAndLastName(el.name);
    }

    function createColoredElementRowHTML(el, items, isFullWidthMonth = true, useScaleName = false, showOwnerParens = false, dateISO = '') {
      const activeItems = items.filter((it) => !it.isCededNormalCard);
      const cededCards = items.filter((it) => it.isCededNormalCard);
      const primaryItem = activeItems[0] || items[0];
      const cfg = getShiftConfig(primaryItem.code);
      const hasAnyPending = items.some((it) => it.pending);
      const hasAnySwap = items.some((it) => it.swapped || it.swapFolga || it.isCededNormalCard);
      const hasAnyNormalSwap = items.some((it) => (it.isNormalSwap && (it.swapped || it.swapFolga)) || it.isCededNormalCard);
      const isOwnEl = Boolean(dateISO && el && Number(el.id) === Number(getCurrentUserId()));
      const hasAnyShiftNote = isOwnEl && items.some((it, idx) =>
        typeof hasNoteForShiftItem === 'function' ? hasNoteForShiftItem(dateISO, el.id, it, idx) : false
      );
      const mainCodesText = (activeItems.length > 0 ? activeItems : items).map((it) => {
        const codeLabel = getShiftConfig(it.code).code;
        const ownerTag = showOwnerParens && it.ownerEl ? formatOwnerInParens(it.ownerEl) : '';
        return `${codeLabel}${ownerTag}`;
      }).join('+');
      const cededExtraText = cededCards.map((c) => formatCededNormalCardText(c, false)).filter(Boolean).join(' • ');
      const codesText = cededExtraText ? `${mainCodesText} (${cededExtraText})` : mainCodesText;
      const scaleLabel = useScaleName ? formatElementScaleNameOnly(el) : formatElementScaleOnly(el);

      const widthClass = isFullWidthMonth ? 'w-full' : (useScaleName ? 'min-w-[118px]' : 'min-w-[92px]');
      const swapOutline = hasAnyPending ? 'ring-2 ring-orange-400 border border-dashed border-orange-200' : (hasAnySwap ? (hasAnyNormalSwap ? 'ring-2 ring-red-600' : 'ring-2 ring-amber-400') : '');
      const swapSymbol = hasAnyPending ? ' <span class="text-xs sm:text-sm font-black">⏳</span>' : (hasAnySwap ? ' <span class="text-xs sm:text-sm font-black">↻</span>' : '');
      const noteBadge = renderShiftNotePillHTML(hasAnyShiftNote, true);

      return `
        <div class="${widthClass} flex items-center justify-between px-1.5 py-0.5 rounded-[4px] gap-1 ${swapOutline}"
          style="background-color:${cfg.bg};color:${cfg.text};">
          <span class="w-1/2 text-left text-[9px] sm:text-[10px] font-bold opacity-95 truncate pr-1">${scaleLabel}</span>
          <span class="flex-1 flex items-center justify-end gap-1 min-w-0">
            <span class="text-[10px] sm:text-[11px] font-extrabold tracking-tight truncate">
              ${codesText}${swapSymbol}
            </span>
            ${noteBadge}
          </span>
        </div>
      `;
    }

    /* ==================== VISTA MÊS (ROLO VERTICAL CONTÍNUO) ==================== */

    function getHeaderModeLabel() {
      if (appState.elements.length === 0) return 'Sem elementos';
      const activeEl = getElementById(appState.selectedElement) || appState.elements[0];
      if (appState.displayMode === 'individual') {
        return formatElementShortLabel(activeEl);
      }
      if (appState.displayMode === 'el_trocas') {
        return `El.Trocas (${formatElementScaleOnly(activeEl)})`;
      }
      return `Todos (${getElementsWithScheduleOrShifts().length})`;
    }

    function buildMonthBlock(year, monthIndex) {
      const todayISO = formatDateISO(new Date());
      const wrapper = document.createElement('div');
      wrapper.className = 'month-block border-b border-slate-800/90';
      wrapper.dataset.year = year;
      wrapper.dataset.month = monthIndex;

      const header = document.createElement('div');
      header.className = 'sticky top-0 z-10 bg-slate-900/95 backdrop-blur-xs border-y border-slate-800 px-3 py-1.5 flex items-center justify-between';
      header.innerHTML = `
        <h2 class="font-extrabold text-sm sm:text-base tracking-wide text-white">
          ${MONTH_NAMES[monthIndex]} — ${year}
        </h2>
        <span class="text-[11px] text-slate-400 font-medium">
          ${getHeaderModeLabel()}
        </span>
      `;
      wrapper.appendChild(header);

      const weekHeader = document.createElement('div');
      weekHeader.className = 'grid grid-cols-7 bg-slate-900/70 border-b border-slate-800 text-center py-1 text-[11px] font-bold text-slate-400';
      WEEKDAY_SHORT.forEach((wd, idx) => {
        const cell = document.createElement('div');
        cell.textContent = wd;
        if (idx >= 5) cell.className = 'text-amber-400/90';
        weekHeader.appendChild(cell);
      });
      wrapper.appendChild(weekHeader);

      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-7 bg-slate-950';

      const firstDay = new Date(year, monthIndex, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

      const cellHeightClass = appState.displayMode === 'individual'
        ? 'min-h-[84px] sm:min-h-[98px]'
        : 'min-h-[82px] sm:min-h-[96px]';

      for (let i = 0; i < startOffset; i++) {
        const empty = document.createElement('div');
        empty.className = `${cellHeightClass} border-r-2 border-b border-slate-700/80 bg-slate-900/20`;
        grid.appendChild(empty);
      }

      for (let day = 1; day <= daysInMonth; day++) {
        const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const isToday = dateISO === todayISO;
        const holidayName = getHolidayName(dateISO);

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.dataset.date = dateISO;
        if (holidayName) cell.title = `Feriado: ${holidayName}`;

        const bgClass = isToday
          ? 'today-ring bg-sky-950/30'
          : (holidayName ? 'bg-rose-950/20' : '');

        cell.className = `${cellHeightClass} border-r-2 border-b border-slate-700/85 p-0 flex flex-col items-stretch justify-start text-left hover:bg-slate-800/50 active:bg-slate-800 transition relative overflow-hidden ${bgClass}`;

        const headerBandClass = isToday
          ? 'bg-sky-500 text-slate-950 border-b border-sky-400'
          : (holidayName
            ? 'bg-rose-900/65 text-rose-100 border-b border-rose-500/45'
            : 'bg-slate-800/95 text-slate-100 border-b border-slate-700/90');

        const topRow = document.createElement('div');
        topRow.className = `w-full relative flex items-center justify-center shrink-0 py-0.5 px-1 ${headerBandClass}`;

        const dayNum = document.createElement('span');
        dayNum.className = 'text-[11px] font-extrabold leading-tight tracking-tight';
        dayNum.textContent = day;
        topRow.appendChild(dayNum);

        if (holidayName) {
          const holTag = document.createElement('span');
          holTag.className = `absolute left-1 text-[8px] font-extrabold uppercase ${isToday ? 'text-slate-900' : 'text-rose-300'}`;
          holTag.textContent = 'FER';
          topRow.appendChild(holTag);
        }

        const myUid = getCurrentUserId();
        const hasNote = myUid ? hasAnyNoteForElementOnDate(dateISO, myUid) : false;
        if (hasNote) {
          const dot = document.createElement('span');
          dot.className = `absolute right-1 w-1.5 h-1.5 rounded-full ${isToday ? 'bg-slate-950' : 'bg-amber-400'}`;
          topRow.appendChild(dot);
        }
        cell.appendChild(topRow);

        const content = document.createElement('div');
        content.style.padding = '4px';

        const activeScheduledElements = getElementsWithScheduleOrShifts();
        if (appState.displayMode === 'individual') {
          content.className = 'w-full flex-1 flex flex-col items-stretch justify-center gap-1 px-0.5';
          const elObj = (appState.selectedElement ? getElementById(appState.selectedElement) : null) || activeScheduledElements[0];
          const items = elObj ? getDayItemsForElement(elObj.id, dateISO) : [];
          if (items.length === 0) {
            content.innerHTML = `<span class="text-[10px] text-slate-600 text-center">—</span>`;
          } else {
            items.forEach((it, idx) => {
              const hasItemNote = elObj && typeof hasNoteForShiftItem === 'function'
                ? hasNoteForShiftItem(dateISO, elObj.id, it, idx)
                : false;
              const isCededCard = Boolean(it.isCededNormalCard);
              const hasSwap = Boolean(it.swapped || it.swapFolga || it.pending || isCededCard);
              if (!hasSwap) {
                content.innerHTML += createShiftBadgeHTML(it, 'individual-wide', hasItemNote);
              } else if (isCededCard) {
                const swapClass = getSwapBadgeClass(it);
                const cededLabel = formatCededNormalCardText(it, false);
                const notePill = renderShiftNotePillHTML(hasItemNote, true);
                content.innerHTML += `
                  <div class="relative w-full flex flex-col items-center justify-center px-1.5 py-1 leading-tight ${swapClass}">
                    <span class="text-[9px] sm:text-[10px] font-extrabold tracking-tight truncate max-w-full ${hasItemNote ? 'pr-3.5' : ''}">${cededLabel}</span>
                    ${hasItemNote ? `<span class="absolute right-1 top-1">${notePill}</span>` : ''}
                  </div>
                `;
              } else {
                const cfg = getShiftConfig(it.code);
                const swapClass = getSwapBadgeClass(it);
                const isFolgaItem = String(it.code || '').toUpperCase() === 'F';
                let subLineHtml = '';
                if (isFolgaItem) {
                  const coveringEl = it.doerEl && (!elObj || Number(it.doerEl.id) !== Number(elObj.id)) ? it.doerEl : null;
                  const coveringShort = coveringEl ? formatElementAbbreviatedName(coveringEl) : '';
                  const swappedSigla = it.swappedShiftCode ? getCustomShiftSigla(it.swappedShiftCode) : '';
                  const parts = [];
                  if (coveringShort) parts.push(`Faz ${coveringShort}`);
                  if (swappedSigla) parts.push(`[${swappedSigla}]`);
                  subLineHtml = parts.join(' ');
                } else {
                  const ownerShort = it.ownerEl ? formatElementAbbreviatedName(it.ownerEl) : '';
                  subLineHtml = ownerShort ? `Fazer a ${ownerShort}` : '';
                }
                const notePill = renderShiftNotePillHTML(hasItemNote, true);
                content.innerHTML += `
                  <div class="relative w-full flex flex-col items-center justify-center rounded-lg px-1 py-1 leading-tight shadow-xs ${swapClass}"
                    style="background-color:${cfg.bg};color:${cfg.text};">
                    <span class="text-xs sm:text-sm font-extrabold tracking-wide truncate max-w-full ${hasItemNote ? 'pr-3.5' : ''}">${cfg.code}</span>
                    ${hasItemNote ? `<span class="absolute right-1 top-1">${notePill}</span>` : ''}
                    ${subLineHtml ? `<span class="text-[8.5px] sm:text-[9px] font-bold opacity-95 truncate max-w-full">${subLineHtml}</span>` : ''}
                  </div>
                `;
              }
            });
          }
        } else if (activeScheduledElements.length === 0) {
          content.className = 'w-full flex-1 flex flex-col items-center justify-center';
          content.innerHTML = `<span class="text-[10px] text-slate-600">—</span>`;
        } else {
          content.className = 'w-full flex flex-col items-stretch gap-1 overflow-hidden';
          const mainEl = getElementById(appState.selectedElement) || appState.elements[0];
          if (appState.displayMode === 'el_trocas') {
            const elementsToDisplay = mainEl ? getSwapPartnersOnDate(mainEl.id, dateISO) : [];
            elementsToDisplay.forEach((el) => {
              const items = getDayItemsForElement(el.id, dateISO);
              if (items.length === 0) return;
              content.innerHTML += createColoredElementRowHTML(el, items, true, false, true, dateISO);
            });
          } else {
            const orderedTodos = getOrderedElementsForTodos(dateISO);
            orderedTodos.forEach(({ el, items }) => {
              content.innerHTML += createColoredElementRowHTML(el, items, true, false, false, dateISO);
            });
          }
        }

        cell.appendChild(content);
        attachPressHandlers(
          cell,
          () => openDayModal(dateISO),
          () => openQuickShiftEditModal(dateISO)
        );
        grid.appendChild(cell);
      }

      wrapper.appendChild(grid);
      return wrapper;
    }

    function initContinuousMonths(centerDateISO) {
      const container = document.getElementById('monthContinuousView');
      container.innerHTML = '';
      renderedMonths = [];

      const center = parseDateISO(centerDateISO);
      const baseYear = center.getFullYear();
      const baseMonth = center.getMonth();

      for (let offset = -4; offset <= 6; offset++) {
        const d = new Date(baseYear, baseMonth + offset, 1);
        const y = d.getFullYear();
        const m = d.getMonth();
        renderedMonths.push({ year: y, month: m });
        container.appendChild(buildMonthBlock(y, m));
      }

      scrollToMonth(baseYear, baseMonth, 'auto');
    }

    function prependEarlierMonths(count = 3) {
      if (renderedMonths.length === 0) return;
      const scrollContainer = document.getElementById('calendarScrollContainer');
      const container = document.getElementById('monthContinuousView');
      const prevScrollHeight = scrollContainer.scrollHeight;

      const first = renderedMonths[0];
      for (let i = 1; i <= count; i++) {
        const d = new Date(first.year, first.month - i, 1);
        const y = d.getFullYear();
        const m = d.getMonth();
        renderedMonths.unshift({ year: y, month: m });
        container.insertBefore(buildMonthBlock(y, m), container.firstChild);
      }

      scrollContainer.scrollTop += (scrollContainer.scrollHeight - prevScrollHeight);
    }

    function appendLaterMonths(count = 3) {
      if (renderedMonths.length === 0) return;
      const container = document.getElementById('monthContinuousView');
      const last = renderedMonths[renderedMonths.length - 1];
      for (let i = 1; i <= count; i++) {
        const d = new Date(last.year, last.month + i, 1);
        const y = d.getFullYear();
        const m = d.getMonth();
        renderedMonths.push({ year: y, month: m });
        container.appendChild(buildMonthBlock(y, m));
      }
    }

    function scrollToMonth(year, monthIndex, behavior = 'smooth') {
      const container = document.getElementById('monthContinuousView');
      const target = container.querySelector(`.month-block[data-year="${year}"][data-month="${monthIndex}"]`);
      if (target) {
        requestAnimationFrame(() => {
          target.scrollIntoView({ behavior, block: 'start' });
        });
      }
    }

    /* ==================== VISTA SEMANA (ROLO VERTICAL CONTÍNUO) ==================== */

    function getElementsForDateInMode(dateISO) {
      const activeScheduled = getElementsWithScheduleOrShifts();
      const selectedObj = appState.selectedElement ? getElementById(appState.selectedElement) : null;
      if (appState.displayMode === 'individual') {
        return selectedObj ? [selectedObj] : (activeScheduled[0] ? [activeScheduled[0]] : []);
      }
      if (activeScheduled.length === 0) return [];
      const mainEl = selectedObj || activeScheduled[0];
      if (appState.displayMode === 'el_trocas') {
        return mainEl ? getSwapPartnersOnDate(mainEl.id, dateISO) : [];
      }
      return getOrderedElementsForTodos(dateISO).map((entry) => entry.el);
    }

    function buildWeekBlock(mondayISO) {
      const sundayISO = addDaysISO(mondayISO, 6);
      const todayISO = formatDateISO(new Date());

      const block = document.createElement('div');
      block.className = 'week-block mb-5 border-b border-slate-800 pb-4';
      block.dataset.monday = mondayISO;

      const header = document.createElement('div');
      header.className = 'sticky top-0 z-10 bg-slate-900/95 backdrop-blur-xs border border-slate-800 rounded-xl px-3 py-2 mb-2.5 flex items-center justify-between';
      header.innerHTML = `
        <span class="font-extrabold text-xs sm:text-sm text-white">Semana: ${formatDatePT(mondayISO)} a ${formatDatePT(sundayISO)}</span>
        <span class="text-[11px] text-slate-400 font-medium">${getHeaderModeLabel()}</span>
      `;
      block.appendChild(header);

      if (appState.elements.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-2';
        empty.innerHTML = `
          <p class="text-sm font-bold text-slate-200">Nenhum elemento registado</p>
          <p class="text-xs text-slate-400">Abra o menu <strong>Elementos</strong> para adicionar elementos e depois atribua as escalas no menu <strong>Escala</strong>.</p>
        `;
        block.appendChild(empty);
        return block;
      }

      const list = document.createElement('div');
      list.className = 'space-y-2';

      for (let i = 0; i < 7; i++) {
        const dISO = addDaysISO(mondayISO, i);
        const isToday = dISO === todayISO;
        const isWeekend = i >= 5;
        const holidayName = getHolidayName(dISO);
        const card = document.createElement('div');
        card.dataset.date = dISO;
        if (holidayName) card.title = `Feriado: ${holidayName}`;

        const cardBgClass = isToday
          ? 'today-ring bg-sky-950/30 border-sky-500'
          : (holidayName
            ? 'bg-rose-950/20 border-rose-500/50'
            : 'bg-slate-900 border-slate-800');

        const headerBandClass = isToday
          ? 'bg-sky-500 text-slate-950 border-b border-sky-400'
          : (holidayName
            ? 'bg-rose-900/65 text-rose-100 border-b border-rose-500/45'
            : 'bg-slate-800/95 text-slate-100 border-b border-slate-700/90');

        card.className = `week-day-card border ${cardBgClass} rounded-2xl overflow-hidden cursor-pointer hover:bg-slate-800/70 transition`;

        const targetElements = getElementsForDateInMode(dISO);
        const pillsHtml = targetElements.map((el) => {
          if (!el) return '';
          let items = getDayItemsForElement(el.id, dISO);
          if (appState.displayMode === 'all') {
            items = items.filter((it) => {
              const c = String(it.code || '').toUpperCase();
              return c !== 'F' && c !== 'FOLGA';
            });
          }
          const isOwnElement = Number(el.id) === Number(getCurrentUserId());
          const note = isOwnElement && hasAnyNoteForElementOnDate(dISO, el.id);

          const renderWeekShiftChips = (shiftItems) => shiftItems.map((it, idx) => {
            const cfg = getShiftConfig(it.code);
            const swapClass = getSwapBadgeClass(it);
            const isCededCard = Boolean(it.isCededNormalCard);
            const hasSwap = Boolean(it.swapped || it.swapFolga || it.pending || isCededCard);
            const hasItemNote = isOwnElement && typeof hasNoteForShiftItem === 'function'
              ? hasNoteForShiftItem(dISO, el.id, it, idx)
              : false;
            const notePill = renderShiftNotePillHTML(hasItemNote, true);
            if (isCededCard) {
              const cededLabel = formatCededNormalCardText(it, true);
              return `<span class="inline-flex items-center justify-between gap-1 font-extrabold text-[10px] px-2 py-0.5 leading-tight ${swapClass}"><span>${cededLabel}</span>${notePill}</span>`;
            }
            const isFolgaItem = String(it.code || '').toUpperCase() === 'F';
            let swapText = '';
            if (hasSwap) {
              if (isFolgaItem) {
                const coveringEl = it.doerEl && Number(it.doerEl.id) !== Number(el.id) ? it.doerEl : null;
                const coveringFull = coveringEl ? formatElementFirstLastAndScale(coveringEl) : '';
                const swappedSigla = it.swappedShiftCode ? getCustomShiftSigla(it.swappedShiftCode) : '';
                if (coveringFull || swappedSigla) {
                  swapText = ` <span class="font-semibold opacity-95">• ${coveringFull ? `Faz ${coveringFull}` : ''}${swappedSigla ? ` [${swappedSigla}]` : ''}</span>`;
                }
              } else if (it.ownerEl) {
                const ownerFull = formatElementFirstLastAndScale(it.ownerEl);
                swapText = ` <span class="font-semibold opacity-95">• Fazer a ${ownerFull} [${cfg.code}]</span>`;
              }
            }
            return `<span class="inline-flex items-center justify-between gap-1 font-extrabold rounded-md text-[10px] px-1.5 py-0.5 leading-tight ${swapClass}"
              style="background-color:${cfg.bg};color:${cfg.text};"><span>${cfg.code}${swapText}</span>${notePill}</span>`;
          }).join('');

          if (appState.displayMode !== 'individual' && items.length > 0) {
            return `
              <div class="flex items-center gap-1">
                ${createColoredElementRowHTML(el, items, false, true, true, dISO)}
                ${note ? '<span class="text-amber-400 text-xs" title="Tem nota">📝</span>' : ''}
              </div>
            `;
          }

          return `
            <div class="bg-slate-800/90 border border-slate-700/80 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 flex-wrap">
              <span class="text-[11px] font-bold text-slate-300">${getFirstAndLastName(el.name)}:</span>
              ${items.length === 0 ? '<span class="text-[11px] text-slate-500">Sem escala</span>' : renderWeekShiftChips(items)}
              ${note ? '<span class="text-amber-400 text-xs" title="Tem nota">📝</span>' : ''}
            </div>
          `;
        }).join('');

        const weekdayLabelClass = isToday
          ? 'text-slate-950'
          : (isWeekend ? 'text-amber-400/90' : '');

        card.innerHTML = `
          <div class="flex items-center justify-between px-3 py-1.5 ${headerBandClass}">
            <div class="flex items-center gap-2 min-w-0">
              ${holidayName ? `<span class="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${isToday ? 'bg-slate-950/15 text-slate-900' : 'bg-rose-950/60 text-rose-300'}">FER</span>` : ''}
              <span class="font-extrabold text-xs sm:text-sm truncate">
                <span class="${weekdayLabelClass}">${WEEKDAY_SHORT[i]}</span>, ${formatDatePT(dISO)}
              </span>
              ${holidayName ? `<span class="text-[10px] font-bold truncate ${isToday ? 'text-slate-900' : 'text-rose-200'}">• ${holidayName}</span>` : ''}
            </div>
            <span class="text-[11px] shrink-0 ml-2 ${isToday ? 'text-slate-900 font-semibold' : 'text-slate-400'}">Toque p/ notas • Segure p/ turno</span>
          </div>
          <div class="p-3 flex flex-wrap gap-1.5">${pillsHtml}</div>
        `;

        attachPressHandlers(
          card,
          () => openDayModal(dISO),
          () => openQuickShiftEditModal(dISO)
        );
        list.appendChild(card);
      }

      block.appendChild(list);
      return block;
    }

    function initContinuousWeeks(centerDateISO) {
      const container = document.getElementById('weekViewContainer');
      container.innerHTML = '';
      renderedWeeks = [];

      const centerMonday = getMondayOfWeek(centerDateISO);
      for (let offset = -3; offset <= 4; offset++) {
        const mon = addDaysISO(centerMonday, offset * 7);
        renderedWeeks.push(mon);
        container.appendChild(buildWeekBlock(mon));
      }

      const target = container.querySelector(`.week-block[data-monday="${centerMonday}"]`);
      if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }

    function prependEarlierWeeks(count = 2) {
      if (renderedWeeks.length === 0) return;
      const scrollContainer = document.getElementById('calendarScrollContainer');
      const container = document.getElementById('weekViewContainer');
      const prevScrollHeight = scrollContainer.scrollHeight;

      const first = renderedWeeks[0];
      for (let i = 1; i <= count; i++) {
        const mon = addDaysISO(first, -i * 7);
        renderedWeeks.unshift(mon);
        container.insertBefore(buildWeekBlock(mon), container.firstChild);
      }

      scrollContainer.scrollTop += (scrollContainer.scrollHeight - prevScrollHeight);
    }

    function appendLaterWeeks(count = 2) {
      if (renderedWeeks.length === 0) return;
      const container = document.getElementById('weekViewContainer');
      const last = renderedWeeks[renderedWeeks.length - 1];
      for (let i = 1; i <= count; i++) {
        const mon = addDaysISO(last, i * 7);
        renderedWeeks.push(mon);
        container.appendChild(buildWeekBlock(mon));
      }
    }

    /* ==================== VISTA DIA (ROLO VERTICAL CONTÍNUO) ==================== */

    function buildDayBlock(dISO) {
      const todayISO = formatDateISO(new Date());
      const isToday = dISO === todayISO;
      const holidayName = getHolidayName(dISO);
      const dObj = parseDateISO(dISO);
      const wdIdx = (dObj.getDay() + 6) % 7;
      const isWeekend = wdIdx >= 5;
      const wdName = WEEKDAY_SHORT[wdIdx];

      const block = document.createElement('div');
      const blockBgClass = isToday
        ? 'today-ring bg-sky-950/30 border-sky-500'
        : (holidayName
          ? 'bg-rose-950/20 border-rose-500/50'
          : 'bg-slate-900 border-slate-800');
      block.className = `day-block mb-3 border ${blockBgClass} rounded-2xl overflow-hidden`;
      block.dataset.date = dISO;
      if (holidayName) block.title = `Feriado: ${holidayName}`;

      const headerBandClass = isToday
        ? 'bg-sky-500 text-slate-950 border-b border-sky-400'
        : (holidayName
          ? 'bg-rose-900/65 text-rose-100 border-b border-rose-500/45'
          : 'bg-slate-800/95 text-slate-100 border-b border-slate-700/90');

      const weekdayLabelClass = isToday
        ? 'text-slate-950'
        : (isWeekend ? 'text-amber-400/90' : '');

      const header = document.createElement('div');
      header.className = `flex items-center justify-between px-3 py-2 cursor-pointer ${headerBandClass}`;
      header.innerHTML = `
        <div class="flex items-center gap-2 min-w-0">
          ${holidayName ? `<span class="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${isToday ? 'bg-slate-950/15 text-slate-900' : 'bg-rose-950/60 text-rose-300'}">FER</span>` : ''}
          <span class="font-extrabold text-sm truncate"><span class="${weekdayLabelClass}">${wdName}</span>, ${formatDatePT(dISO)}</span>
          ${holidayName ? `<span class="text-[10px] font-bold truncate ${isToday ? 'text-slate-900' : 'text-rose-200'}">• ${holidayName}</span>` : ''}
        </div>
        <span class="text-[11px] shrink-0 ml-2 ${isToday ? 'text-slate-900 font-semibold' : 'text-slate-400'}">Segure para alterar turno</span>
      `;
      attachPressHandlers(
        header,
        () => openDayModal(dISO),
        () => openQuickShiftEditModal(dISO)
      );
      block.appendChild(header);

      const contentBody = document.createElement('div');
      contentBody.className = 'p-3 space-y-2.5';

      if (appState.elements.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'text-xs text-slate-400 text-center py-3';
        empty.textContent = 'Nenhum elemento registado.';
        contentBody.appendChild(empty);
        block.appendChild(contentBody);
        return block;
      }

      const targetElements = getElementsForDateInMode(dISO);
      targetElements.forEach((el) => {
        if (!el) return;
        let items = getDayItemsForElement(el.id, dISO);
        if (appState.displayMode === 'all') {
          items = items.filter((it) => {
            const c = String(it.code || '').toUpperCase();
            return c !== 'F' && c !== 'FOLGA';
          });
        }
        const swapNotes = items.map((i) => i.note).filter(Boolean).join(' • ');
        const isOwnElement = Number(el.id) === Number(getCurrentUserId());
        const notesInputsHtml = isOwnElement ? buildElementNotesHTML(dISO, el, items, 'day') : '';

        const renderDayShiftBadges = (shiftItems) => shiftItems.map((it, idx) => {
          const cfg = getShiftConfig(it.code);
          const swapClass = getSwapBadgeClass(it);
          const isCededCard = Boolean(it.isCededNormalCard);
          const hasSwap = Boolean(it.swapped || it.swapFolga || it.pending || isCededCard);
            const hasItemNote = isOwnElement && typeof hasNoteForShiftItem === 'function'
              ? hasNoteForShiftItem(dISO, el.id, it, idx)
              : false;
            const notePill = renderShiftNotePillHTML(hasItemNote, false);
          if (isCededCard) {
            const cededLabel = formatCededNormalCardText(it, true);
            return `<span class="inline-flex items-center justify-between gap-1.5 font-extrabold text-xs px-2.5 py-0.5 leading-tight ${swapClass}"><span>${cededLabel}</span>${notePill}</span>`;
          }
          const isFolgaItem = String(it.code || '').toUpperCase() === 'F';
          let swapText = '';
          if (hasSwap) {
            if (isFolgaItem) {
              const coveringEl = it.doerEl && Number(it.doerEl.id) !== Number(el.id) ? it.doerEl : null;
              const coveringFull = coveringEl ? formatElementFirstLastAndScale(coveringEl) : '';
              const swappedSigla = it.swappedShiftCode ? getCustomShiftSigla(it.swappedShiftCode) : '';
              if (coveringFull || swappedSigla) {
                swapText = ` <span class="font-semibold opacity-95">• ${coveringFull ? `Faz ${coveringFull}` : ''}${swappedSigla ? ` [${swappedSigla}]` : ''}</span>`;
              }
            } else if (it.ownerEl) {
              const ownerFull = formatElementFirstLastAndScale(it.ownerEl);
              swapText = ` <span class="font-semibold opacity-95">• Fazer a ${ownerFull} [${cfg.code}]</span>`;
            }
          }
          return `<span class="inline-flex items-center justify-between gap-1.5 font-extrabold rounded-md text-xs px-2 py-0.5 leading-tight ${swapClass}"
            style="background-color:${cfg.bg};color:${cfg.text};"><span>${cfg.code}${swapText}</span>${notePill}</span>`;
        }).join('');

        const row = document.createElement('div');
        row.className = 'bg-slate-800/70 border border-slate-700/80 rounded-xl p-2.5 space-y-2';
        if (appState.displayMode === 'all') {
          row.innerHTML = `
            <div class="flex items-center w-full">
              <div class="w-1/2 pr-2 min-w-0">
                <div class="font-extrabold text-xs sm:text-sm text-white truncate">
                  ${el.scaleNum ? `<span class="text-sky-400 mr-1.5">${el.scaleNum}</span>` : ''}${getFirstAndLastName(el.name)}
                </div>
                <div class="text-[11px] text-slate-400 truncate">
                  ${el.category ? `Cat.: ${el.category}` : ''}${el.srh ? `${el.category ? ' • ' : ''}SRH: ${el.srh}` : ''}
                </div>
              </div>
              <div class="w-1/2 flex items-center justify-start gap-1.5 flex-wrap">
                ${items.length === 0 ? '<span class="text-xs text-slate-500">Sem escala</span>' : renderDayShiftBadges(items)}
              </div>
            </div>
            ${swapNotes ? `<div class="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-2.5 py-1">${swapNotes}</div>` : ''}
            <div class="space-y-1.5">${notesInputsHtml}</div>
          `;
        } else {
          row.innerHTML = `
            <div class="flex items-center w-full">
              <div class="w-1/2 pr-2 min-w-0">
                <div class="font-extrabold text-xs sm:text-sm text-white truncate">${getFirstAndLastName(el.name)}</div>
                <div class="text-[11px] text-slate-400 truncate">
                  ${el.category ? `Cat.: ${el.category} • ` : ''}Nr. Escala: ${el.scaleNum || '—'}${el.srh ? ` • SRH: ${el.srh}` : ''}
                </div>
              </div>
              <div class="w-1/2 flex items-center justify-start gap-1.5 flex-wrap">
                ${items.length === 0 ? '<span class="text-xs text-slate-500">Sem escala</span>' : renderDayShiftBadges(items)}
              </div>
            </div>
            ${swapNotes ? `<div class="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-2.5 py-1">${swapNotes}</div>` : ''}
            <div class="space-y-1.5">${notesInputsHtml}</div>
          `;
        }

        row.querySelectorAll('.btn-day-save-note').forEach((btn) => {
          btn.addEventListener('click', () => {
            const shiftKey = btn.dataset.shiftKey || '';
            const inp = row.querySelector(`.day-note-input[data-el="${el.id}"][data-shift-key="${shiftKey}"]`);
            if (inp) {
              setNote(dISO, el.id, inp.value, shiftKey);
              showToast('Nota guardada.');
            }
          });
        });

        contentBody.appendChild(row);
      });

      block.appendChild(contentBody);
      return block;
    }

    function initContinuousDays(centerDateISO) {
      const container = document.getElementById('dayViewContainer');
      container.innerHTML = '';
      renderedDays = [];

      for (let offset = -10; offset <= 14; offset++) {
        const dISO = addDaysISO(centerDateISO, offset);
        renderedDays.push(dISO);
        container.appendChild(buildDayBlock(dISO));
      }

      const target = container.querySelector(`.day-block[data-date="${centerDateISO}"]`);
      if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }

    function prependEarlierDays(count = 7) {
      if (renderedDays.length === 0) return;
      const scrollContainer = document.getElementById('calendarScrollContainer');
      const container = document.getElementById('dayViewContainer');
      const prevScrollHeight = scrollContainer.scrollHeight;

      const first = renderedDays[0];
      for (let i = 1; i <= count; i++) {
        const dISO = addDaysISO(first, -i);
        renderedDays.unshift(dISO);
        container.insertBefore(buildDayBlock(dISO), container.firstChild);
      }

      scrollContainer.scrollTop += (scrollContainer.scrollHeight - prevScrollHeight);
    }

    function appendLaterDays(count = 7) {
      if (renderedDays.length === 0) return;
      const container = document.getElementById('dayViewContainer');
      const last = renderedDays[renderedDays.length - 1];
      for (let i = 1; i <= count; i++) {
        const dISO = addDaysISO(last, i);
        renderedDays.push(dISO);
        container.appendChild(buildDayBlock(dISO));
      }
    }

    /* ==================== CONTRASTE DE FUNDO GERAL ==================== */

    function isHexColorLight(hex) {
      if (!hex || typeof hex !== 'string') return false;
      const clean = hex.replace('#', '').trim();
      if (clean.length !== 6 && clean.length !== 3) return false;
      const full = clean.length === 3
        ? clean.split('').map((c) => c + c).join('')
        : clean;
      const r = parseInt(full.slice(0, 2), 16);
      const g = parseInt(full.slice(2, 4), 16);
      const b = parseInt(full.slice(4, 6), 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return luminance > 0.58;
    }

    function applyAppBackgroundColor(hexColor) {
      const color = hexColor || '#ffffff';
      document.documentElement.style.setProperty('--app-bg', color);
      if (isHexColorLight(color)) {
        document.body.classList.add('light-theme');
      } else {
        document.body.classList.remove('light-theme');
      }
    }

    /* ==================== SINCRONIZAÇÃO DE INTERFACE ==================== */

    function syncControlsUI() {
      applyAppBackgroundColor(getUserAppBgColor());

      const btnT1M1 = document.getElementById('btnToggleT1Minus1');
      if (btnT1M1) {
        const t0CustomCode = getCustomShiftSigla('T0') || 'T0';
        btnT1M1.textContent = `${t0CustomCode}-1`;
        if (getUserT1Minus1()) {
          btnT1M1.className = 'px-2 py-1 text-[11px] font-extrabold rounded-lg border border-amber-400 bg-amber-500 text-slate-950 shadow-xs transition active:scale-95 shrink-0';
          btnT1M1.title = `${t0CustomCode}-1 ATIVO (Pessoal): Turno 0 (${t0CustomCode}) colocado no dia anterior na sua vista. Clique para repor.`;
        } else {
          btnT1M1.className = 'px-2 py-1 text-[11px] font-extrabold rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white transition active:scale-95 shrink-0';
          btnT1M1.title = `${t0CustomCode}-1 DESATIVADO (Pessoal): Clique para colocar o Turno 0 (${t0CustomCode}) no dia anterior na sua vista.`;
        }
      }

      const elSelect = document.getElementById('elementSelect');
      const orderedHeaderElements = getHeaderOrderedElements();
      const myUid = getCurrentUserId();
      const myOwnEl = myUid ? getElementById(myUid) : null;
      const isLvl2WithoutSchedule = Boolean(!isAdmin() && !isGuest() && myOwnEl && !userHasOwnSchedule(myUid));

      if (orderedHeaderElements.length === 0 && !isLvl2WithoutSchedule) {
        elSelect.innerHTML = `<option value="">Sem elementos c/ escala</option>`;
        elSelect.disabled = true;
        document.getElementById('subHeaderInfo').textContent = `${appState.elements.length} registado(s) • 0 com escala`;
      } else {
        elSelect.disabled = false;
        const ownEmptyOption = isLvl2WithoutSchedule
          ? `<option value="${myUid}">${formatElementShortLabel(myOwnEl)} (Sem escala)</option>`
          : '';
        const otherScheduled = isLvl2WithoutSchedule
          ? orderedHeaderElements.filter((el) => Number(el.id) !== Number(myUid))
          : orderedHeaderElements;
        elSelect.innerHTML = ownEmptyOption + otherScheduled.map((el) =>
          `<option value="${el.id}">${formatElementShortLabel(el)}</option>`
        ).join('');

        if (!appState.selectedElement || !getElementById(appState.selectedElement)) {
          appState.selectedElement = isLvl2WithoutSchedule ? myUid : orderedHeaderElements[0].id;
        }
        elSelect.value = String(appState.selectedElement);
        const activeEl = getElementById(appState.selectedElement);
        document.getElementById('subHeaderInfo').textContent = `${orderedHeaderElements.length} elemento(s) • ${activeEl ? getFirstAndLastName(activeEl.name) : ''}`;
      }

      const btnInd = document.getElementById('btnModeIndividual');
      const btnElTr = document.getElementById('btnModeElTrocas');
      const btnAll = document.getElementById('btnModeAll');

      const activeModeClass = 'px-2 py-1 text-[11px] font-bold rounded-md bg-sky-600 text-white shadow-xs transition';
      const inactiveModeClass = 'px-2 py-1 text-[11px] font-semibold rounded-md text-slate-300 hover:text-white transition';

      btnInd.className = appState.displayMode === 'individual' ? activeModeClass : inactiveModeClass;
      btnElTr.className = appState.displayMode === 'el_trocas' ? activeModeClass : inactiveModeClass;
      btnAll.className = appState.displayMode === 'all' ? activeModeClass : inactiveModeClass;

      const views = [
        { id: 'btnViewMonth', mode: 'month' },
        { id: 'btnViewWeek', mode: 'week' },
        { id: 'btnViewDay', mode: 'day' }
      ];
      views.forEach((v) => {
        const b = document.getElementById(v.id);
        if (appState.viewMode === v.mode) {
          b.className = 'px-2 py-1 text-[11px] font-bold rounded-md bg-slate-600 text-white shadow-xs transition';
        } else {
          b.className = 'px-2 py-1 text-[11px] font-semibold rounded-md text-slate-300 hover:text-white transition';
        }
      });
    }

    function renderActiveView() {
      const mView = document.getElementById('monthContinuousView');
      const wView = document.getElementById('weekViewContainer');
      const dView = document.getElementById('dayViewContainer');

      mView.classList.add('hidden');
      wView.classList.add('hidden');
      dView.classList.add('hidden');

      if (appState.viewMode === 'month') {
        mView.classList.remove('hidden');
        initContinuousMonths(appState.focusedDate);
      } else if (appState.viewMode === 'week') {
        wView.classList.remove('hidden');
        initContinuousWeeks(appState.focusedDate);
      } else {
        dView.classList.remove('hidden');
        initContinuousDays(appState.focusedDate);
      }
    }
