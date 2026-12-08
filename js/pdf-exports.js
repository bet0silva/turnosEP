/* Turnos EP — v8_16_27 */
/* ==================== EXPORTAÇÃO PDF (LISTAGEM DE ELEMENTOS E FOLHAS DE TROCAS) ==================== */

    /* ==================== PDF: LISTAGEM DE ELEMENTOS ==================== */
    function buildElementsListJsPDF() {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('Biblioteca PDF a carregar. Tente novamente dentro de instantes.');
        return null;
      }
      const list = getOrderedElementsForManagementAndPdf();
      if (list.length === 0) {
        showToast('Não existem elementos na listagem para exportar.');
        return null;
      }

      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const sortMode = document.getElementById('elementsSortSelect')?.value || appState.elementsSortMode || 'scaleNum';
      const sortLabelMap = {
        scaleNum: 'Nr. Escala (Ordem Numérica)',
        alpha: 'Ordem Alfabética (Nome)',
        category: 'Categoria (Hierarquia + Nr. Escala)'
      };

      doc.setTextColor(0, 0, 0);
      doc.setDrawColor(0, 0, 0);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('Listagem de Elementos — Turnos EP', 14, 16);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(
        `Ordenação: ${sortLabelMap[sortMode] || sortMode}  |  Data: ${formatDatePT(formatDateISO(new Date()))}  |  Total: ${list.length}`,
        14,
        22
      );

      let y = 30;
      const drawTableHeader = (yPos) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text('#', 14, yPos);
        doc.text('Nr. Escala', 23, yPos);
        doc.text('Nome', 44, yPos);
        doc.text('Nome Escala', 112, yPos);
        doc.text('Categoria', 146, yPos);
        doc.text('SRH', 180, yPos);
        doc.setLineWidth(0.35);
        doc.line(14, yPos + 2, 196, yPos + 2);
      };

      drawTableHeader(y);
      y += 7;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);

      list.forEach((el, idx) => {
        if (y > 278) {
          doc.addPage('a4', 'portrait');
          y = 18;
          drawTableHeader(y);
          y += 7;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
        }
        doc.text(String(idx + 1), 14, y);
        doc.text(String(el.scaleNum || '—'), 23, y);
        doc.text(String(el.name || '').slice(0, 38), 44, y);
        doc.text(String(el.scaleName || '—').slice(0, 18), 112, y);
        doc.text(String(el.category || '—').slice(0, 18), 146, y);
        doc.text(String(el.srh || '—').slice(0, 14), 180, y);
        doc.setLineWidth(0.1);
        doc.setDrawColor(210, 210, 210);
        doc.line(14, y + 1.8, 196, y + 1.8);
        doc.setDrawColor(0, 0, 0);
        y += 6;
      });

      const fileName = `listagem_elementos_${formatDateISO(new Date())}.pdf`;
      return { doc, fileName };
    }

    function renderElementsPdfHTMLPreview(list, sortLabel, datePT) {
      const escapeHtml = (str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const rowsHtml = list.map((el, idx) => `
        <tr style="border-bottom:1px solid #d1d5db;">
          <td style="padding:6px 8px;font-size:11px;">${idx + 1}</td>
          <td style="padding:6px 8px;font-size:11px;font-weight:700;">${escapeHtml(el.scaleNum || '—')}</td>
          <td style="padding:6px 8px;font-size:11px;">${escapeHtml(el.name || '')}</td>
          <td style="padding:6px 8px;font-size:11px;">${escapeHtml(el.scaleName || '—')}</td>
          <td style="padding:6px 8px;font-size:11px;">${escapeHtml(el.category || '—')}</td>
          <td style="padding:6px 8px;font-size:11px;">${escapeHtml(el.srh || '—')}</td>
        </tr>
      `).join('');

      return `
        <div style="padding:24px 28px;font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;">
          <div style="font-size:18px;font-weight:700;margin-bottom:4px;">Listagem de Elementos — Turnos EP</div>
          <div style="font-size:11px;color:#334155;margin-bottom:16px;">
            Ordenação: <strong>${escapeHtml(sortLabel)}</strong> &nbsp;|&nbsp; Data: <strong>${escapeHtml(datePT)}</strong> &nbsp;|&nbsp; Total: <strong>${list.length}</strong>
          </div>
          <table style="width:100%;border-collapse:collapse;text-align:left;">
            <thead>
              <tr style="border-bottom:2px solid #000;background:#f8fafc;">
                <th style="padding:6px 8px;font-size:11px;font-weight:700;width:36px;">#</th>
                <th style="padding:6px 8px;font-size:11px;font-weight:700;width:85px;">Nr. Escala</th>
                <th style="padding:6px 8px;font-size:11px;font-weight:700;">Nome</th>
                <th style="padding:6px 8px;font-size:11px;font-weight:700;width:120px;">Nome Escala</th>
                <th style="padding:6px 8px;font-size:11px;font-weight:700;width:130px;">Categoria</th>
                <th style="padding:6px 8px;font-size:11px;font-weight:700;width:85px;">SRH</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      `;
    }

    function openElementsPdfPreviewModal() {
      const list = getOrderedElementsForManagementAndPdf();
      if (list.length === 0) {
        showToast('Não existem elementos na listagem para exportar.');
        return;
      }
      const sortMode = document.getElementById('elementsSortSelect')?.value || appState.elementsSortMode || 'scaleNum';
      const sortLabelMap = {
        scaleNum: 'Nr. Escala (Ordem Numérica)',
        alpha: 'Ordem Alfabética (Nome)',
        category: 'Categoria (Hierarquia + Nr. Escala)'
      };
      const sortLabel = sortLabelMap[sortMode] || sortMode;
      const datePT = formatDatePT(formatDateISO(new Date()));

      document.getElementById('elementsPdfModalSubtitle').textContent = `${sortLabel} • ${list.length} elemento(s)`;
      document.getElementById('elementsPdfSheetPreview').innerHTML = renderElementsPdfHTMLPreview(list, sortLabel, datePT);
      document.getElementById('elementsPdfModal').classList.remove('hidden');
    }

    function closeElementsPdfPreviewModal() {
      document.getElementById('elementsPdfModal').classList.add('hidden');
    }

    function downloadElementsListPdf() {
      const result = buildElementsListJsPDF();
      if (!result) return;
      result.doc.save(result.fileName);
      showToast(`PDF transferido: ${result.fileName}`);
    }

    async function shareElementsListPdf() {
      const result = buildElementsListJsPDF();
      if (!result) return;

      const pdfBlob = result.doc.output('blob');
      const pdfFile = new File([pdfBlob], result.fileName, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        try {
          await navigator.share({
            title: 'Listagem de Elementos — Turnos EP',
            text: `Listagem de Elementos (${result.fileName})`,
            files: [pdfFile]
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }

      result.doc.save(result.fileName);
      showToast('PDF transferido! Utilize o menu de partilha do dispositivo (Gmail, WhatsApp, Files) para enviar o ficheiro guardado.');
    }

    function exportElementsListToPDF() {
      openElementsPdfPreviewModal();
    }

    /* ==================== GERAÇÃO DE FOLHAS DE TROCAS (FORMATO EXCEL VBA -> PDF) ==================== */

    let currentPdfSwapRuleId = null;
    let currentPdfElementSlotIdx = 0;

    function getElementScaleNameForSheet(el) {
      if (!el) return '';
      if (el.scaleName && String(el.scaleName).trim()) return String(el.scaleName).trim();
      const parts = String(el.name || '').trim().split(/\s+/).filter(Boolean);
      return parts.length > 0 ? parts[parts.length - 1] : '';
    }

    function mapShiftCodeToExcelCol(code) {
      const c = String(code || '').toUpperCase();
      if (c === 'T1' || c === '08-16') return '08-16';
      if (c === 'T2' || c === '08-19') return '08-19';
      if (c === 'T3' || c === '16-00') return '16-00';
      if (c === 'T0' || c === '00-08') return '00-08';
      return '';
    }

    function escapeSheetHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    function buildSwapSheetDataForRule(rule) {
      const startDate = rule.startDate;
      if (!startDate) {
        return { monthLabel: '', slots: [] };
      }
      const rawEndDate = rule.endDate;
      const endDate = (rawEndDate && rawEndDate >= startDate) ? rawEndDate : startDate;
      const totalDays = Math.max(0, diffDays(startDate, endDate));
      const startObj = parseDateISO(startDate);
      const monthLabel = MONTH_NAMES[startObj.getMonth()] || '';

      let slots = [];
      if (rule.category === 'certas') {
        slots = [
          { slotTitle: 'Elemento 1', element: getElementById(rule.elA), trocar: [], fazer: [] },
          { slotTitle: 'Elemento 2', element: getElementById(rule.elB), trocar: [], fazer: [] },
          { slotTitle: 'Elemento 3', element: getElementById(rule.elC), trocar: [], fazer: [] }
        ];
      } else {
        slots = [
          { slotTitle: 'Elemento 1', element: getElementById(rule.el1), trocar: [], fazer: [] },
          { slotTitle: 'Elemento 2', element: getElementById(rule.el2), trocar: [], fazer: [] }
        ];
      }

      const pushEntry = (slotIdx, side, dateISO, turnoStr, partnerEl) => {
        if (!slots[slotIdx]) return;
        slots[slotIdx][side].push({
          dateISO,
          datePT: formatDatePT(dateISO),
          turno: turnoStr,
          partnerScaleNum: partnerEl && partnerEl.scaleNum ? String(partnerEl.scaleNum).trim() : '',
          partnerScaleName: getElementScaleNameForSheet(partnerEl)
        });
      };

      for (let d = 0; d <= totalDays; d++) {
        const curISO = addDaysISO(startDate, d);

        if (rule.category === 'certas') {
          const elA = slots[0].element;
          const elB = slots[1].element;
          const elC = slots[2].element;
          const phase = mod(d, 6);

          if (rule.subType === '1_2') {
            if (phase === 0) {
              pushEntry(0, 'trocar', curISO, '16-00', elB);
              pushEntry(1, 'fazer', curISO, '16-00', elA);
            } else if (phase === 1) {
              pushEntry(1, 'trocar', curISO, '08-19', elA);
              pushEntry(0, 'fazer', curISO, '08-19', elB);
            } else if (phase === 2) {
              pushEntry(1, 'trocar', curISO, '16-00', elC);
              pushEntry(2, 'fazer', curISO, '16-00', elB);
            } else if (phase === 3) {
              pushEntry(2, 'trocar', curISO, '08-19', elB);
              pushEntry(1, 'fazer', curISO, '08-19', elC);
            } else if (phase === 4) {
              pushEntry(2, 'trocar', curISO, '16-00', elA);
              pushEntry(0, 'fazer', curISO, '16-00', elC);
            } else if (phase === 5) {
              pushEntry(0, 'trocar', curISO, '08-19', elC);
              pushEntry(2, 'fazer', curISO, '08-19', elA);
            }
          } else if (rule.subType === '2_4') {
            const elev = rule.elevador || '16-00';
            if (elev === '16-00') {
              const dPlus2 = addDaysISO(startDate, d + 2);
              const dPlus4 = addDaysISO(startDate, d + 4);
              if (phase === 0) {
                if (d === 0) {
                  // Na data inicial (d = 0), Elemento C tem T0 (00-08) e quem faz é o Elemento A
                  pushEntry(2, 'trocar', curISO, '00-08', elA);
                }
                pushEntry(0, 'trocar', curISO, '16-00', elB);
                pushEntry(0, 'fazer', dPlus2, '16-00', elB);
                pushEntry(0, 'trocar', dPlus2, '00-08', elB);
                pushEntry(0, 'fazer', dPlus4, '00-08', elB);
              } else if (phase === 2) {
                pushEntry(1, 'trocar', curISO, '16-00', elC);
                pushEntry(1, 'fazer', dPlus2, '16-00', elC);
                pushEntry(1, 'trocar', dPlus2, '00-08', elC);
                pushEntry(1, 'fazer', dPlus4, '00-08', elC);
              } else if (phase === 4) {
                pushEntry(2, 'trocar', curISO, '16-00', elA);
                pushEntry(2, 'fazer', dPlus2, '16-00', elA);
                pushEntry(2, 'trocar', dPlus2, '00-08', elA);
                pushEntry(2, 'fazer', dPlus4, '00-08', elA);
              }
            } else if (elev === '00-08') {
              const dPlus2 = addDaysISO(startDate, d + 2);
              if (phase === 0) {
                pushEntry(0, 'trocar', curISO, '16-00', elA);
                pushEntry(0, 'fazer', dPlus2, '16-00', elA);
                pushEntry(2, 'trocar', curISO, '00-08', elC);
                pushEntry(2, 'fazer', dPlus2, '00-08', elC);
              } else if (phase === 2) {
                pushEntry(0, 'trocar', curISO, '00-08', elA);
                pushEntry(0, 'fazer', dPlus2, '00-08', elA);
                pushEntry(1, 'trocar', curISO, '16-00', elB);
                pushEntry(1, 'fazer', dPlus2, '16-00', elB);
              } else if (phase === 4) {
                pushEntry(1, 'trocar', curISO, '00-08', elB);
                pushEntry(1, 'fazer', dPlus2, '00-08', elB);
                pushEntry(2, 'trocar', curISO, '16-00', elC);
                pushEntry(2, 'fazer', dPlus2, '16-00', elC);
              }
            } else if (elev === '08-16') {
              if (phase === 0) {
                pushEntry(0, 'trocar', curISO, '08-16', elB);
                pushEntry(1, 'fazer', curISO, '08-16', elA);
              } else if (phase === 1) {
                pushEntry(0, 'trocar', curISO, '08-19', elB);
                pushEntry(1, 'fazer', curISO, '08-19', elA);
              } else if (phase === 2) {
                pushEntry(2, 'trocar', curISO, '08-16', elA);
                pushEntry(0, 'fazer', curISO, '08-16', elC);
              } else if (phase === 3) {
                pushEntry(2, 'trocar', curISO, '08-19', elA);
                pushEntry(0, 'fazer', curISO, '08-19', elC);
              } else if (phase === 4) {
                pushEntry(1, 'trocar', curISO, '08-16', elC);
                pushEntry(2, 'fazer', curISO, '08-16', elB);
              } else if (phase === 5) {
                pushEntry(1, 'trocar', curISO, '08-19', elC);
                pushEntry(2, 'fazer', curISO, '08-19', elB);
              }
            } else if (elev === '08-19') {
              if (phase === 0) {
                pushEntry(0, 'trocar', curISO, '08-19', elB);
                pushEntry(1, 'fazer', curISO, '08-19', elA);
              } else if (phase === 1) {
                pushEntry(2, 'trocar', curISO, '08-16', elA);
                pushEntry(0, 'fazer', curISO, '08-16', elC);
              } else if (phase === 2) {
                pushEntry(2, 'trocar', curISO, '08-19', elA);
                pushEntry(0, 'fazer', curISO, '08-19', elC);
              } else if (phase === 3) {
                pushEntry(1, 'trocar', curISO, '08-16', elC);
                pushEntry(2, 'fazer', curISO, '08-16', elB);
              } else if (phase === 4) {
                pushEntry(1, 'trocar', curISO, '08-19', elC);
                pushEntry(2, 'fazer', curISO, '08-19', elB);
              } else if (phase === 5) {
                pushEntry(0, 'trocar', curISO, '08-16', elB);
                pushEntry(1, 'fazer', curISO, '08-16', elA);
              }
            }
          }
        } else if (rule.category === 'normal') {
          const el1Obj = slots[0].element;
          const el2Obj = slots[1].element;
          const turnoEl1 = rule.shiftCode1 || rule.shiftCode;
          const rawShift2 = String(rule.shiftCode2 || rule.shiftCode || '');
          const [turnoEl2Clean, shift2Source] = rawShift2.includes('|')
            ? rawShift2.split('|')
            : [rawShift2, (rule.startDate === rule.endDate ? 'TROCA' : 'DESTROCA')];

          const codes1List = parseShiftCodesList(turnoEl1);
          const codes2List = parseShiftCodesList(turnoEl2Clean);
          if (shift2Source === 'TROCA' || rule.startDate === rule.endDate) {
            if (curISO === rule.startDate) {
              codes2List.forEach((c2) => {
                const turnoCol2 = mapShiftCodeToExcelCol(c2);
                if (turnoCol2) {
                  pushEntry(1, 'trocar', curISO, turnoCol2, el1Obj);
                  pushEntry(0, 'fazer', curISO, turnoCol2, el2Obj);
                }
              });
            }
          } else {
            if (curISO === rule.startDate) {
              codes1List.forEach((c1) => {
                const turnoCol1 = mapShiftCodeToExcelCol(c1);
                if (turnoCol1) {
                  pushEntry(0, 'trocar', curISO, turnoCol1, el2Obj);
                  pushEntry(1, 'fazer', curISO, turnoCol1, el1Obj);
                }
              });
            }
            if (curISO === rule.endDate) {
              codes2List.forEach((c2) => {
                const turnoCol2 = mapShiftCodeToExcelCol(c2);
                if (turnoCol2) {
                  pushEntry(1, 'trocar', curISO, turnoCol2, el1Obj);
                  pushEntry(0, 'fazer', curISO, turnoCol2, el2Obj);
                }
              });
            }
          }
        }
      }

      return { monthLabel, slots };
    }

    function splitDigits(val, boxesCount) {
      const clean = String(val || '').trim();
      const arr = new Array(boxesCount).fill('');
      if (!clean) return arr;
      const startPos = Math.max(0, boxesCount - clean.length);
      for (let i = 0; i < Math.min(clean.length, boxesCount); i++) {
        arr[startPos + i] = clean[clean.length - Math.min(clean.length, boxesCount) + i];
      }
      return arr;
    }

    function renderSwapSheetHTMLPreview(monthLabel, slotData) {
      const el = slotData.element || {};
      const scaleDigits = splitDigits(el.scaleNum, 4);
      const srhDigits = splitDigits(el.srh, 6);
      const nomeEscala = escapeSheetHtml(getElementScaleNameForSheet(el));
      const categoria = escapeSheetHtml(String(el.category || '').toUpperCase());
      const nomeCompleto = escapeSheetHtml(String(el.name || '').toUpperCase());

      const rowsCount = Math.max(20, slotData.trocar.length, slotData.fazer.length);
      let tableRowsHtml = '';

      for (let r = 0; r < rowsCount; r++) {
        const tr = slotData.trocar[r] || null;
        const fz = slotData.fazer[r] || null;
        const trDigits = splitDigits(tr ? tr.partnerScaleNum : '', 4);
        const fzDigits = splitDigits(fz ? fz.partnerScaleNum : '', 4);

        tableRowsHtml += `
          <tr style="height:20px;">
            <td style="border-left:1.5px solid #000;border-right:1px solid #000;border-bottom:1px solid #000;text-align:center;font-weight:600;font-size:10px;">${tr ? tr.datePT : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${tr && tr.turno === '08-16' ? 'X' : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${tr && tr.turno === '08-19' ? 'X' : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${tr && tr.turno === '16-00' ? 'X' : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${tr && tr.turno === '00-08' ? 'X' : ''}</td>
            <td style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${trDigits[0]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${trDigits[1]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${trDigits[2]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${trDigits[3]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;padding:0 3px;">${tr ? escapeSheetHtml(tr.partnerScaleName) : ''}</td>
            <td style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
            <td style="border-left:1.5px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>

            <td style="width:10px;border:none;"></td>

            <td style="border-left:1.5px solid #000;border-right:1px solid #000;border-bottom:1px solid #000;text-align:center;font-weight:600;font-size:10px;">${fz ? fz.datePT : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${fz && fz.turno === '08-16' ? 'X' : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${fz && fz.turno === '08-19' ? 'X' : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${fz && fz.turno === '16-00' ? 'X' : ''}</td>
            <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:11px;">${fz && fz.turno === '00-08' ? 'X' : ''}</td>
            <td style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${fzDigits[0]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${fzDigits[1]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${fzDigits[2]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;">${fzDigits[3]}</td>
            <td style="border:1px solid #000;text-align:center;font-size:10px;font-weight:600;padding:0 3px;">${fz ? escapeSheetHtml(fz.partnerScaleName) : ''}</td>
            <td style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
            <td style="border-left:1.5px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
          </tr>
        `;
      }

      return `
        <div style="padding:16px 20px;font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;">
          <div style="text-align:center;font-size:16px;font-weight:700;line-height:1.2;">Registo de Trocas de Serviço</div>
          <div style="text-align:center;font-size:9px;font-weight:700;margin-bottom:8px;">anexo circular 1-GDG-2026</div>

          <div style="display:flex;justify-content:center;align-items:center;gap:8px;margin-bottom:10px;">
            <span style="font-size:14px;">Mês</span>
            <span style="font-size:14px;font-weight:700;border-bottom:1px solid #000;min-width:110px;text-align:center;padding:0 8px;">${monthLabel}</span>
          </div>

          <table style="width:100%;border-collapse:collapse;margin-bottom:6px;font-size:11px;">
            <tr>
              <td style="width:65px;text-align:center;">N.º escala</td>
              <td style="width:20px;height:22px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${scaleDigits[0]}</td>
              <td style="width:20px;height:22px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${scaleDigits[1]}</td>
              <td style="width:20px;height:22px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${scaleDigits[2]}</td>
              <td style="width:20px;height:22px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${scaleDigits[3]}</td>
              <td style="width:85px;text-align:center;">Nome escala</td>
              <td style="width:140px;border:1px solid #000;text-align:center;font-weight:700;font-size:13px;">${nomeEscala}</td>
              <td style="width:55px;text-align:center;">SRH</td>
              <td style="width:20px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${srhDigits[0]}</td>
              <td style="width:20px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${srhDigits[1]}</td>
              <td style="width:20px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${srhDigits[2]}</td>
              <td style="width:20px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${srhDigits[3]}</td>
              <td style="width:20px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${srhDigits[4]}</td>
              <td style="width:20px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${srhDigits[5]}</td>
              <td></td>
            </tr>
          </table>

          <table style="width:100%;border-collapse:collapse;margin-bottom:12px;font-size:11px;">
            <tr>
              <td style="width:65px;text-align:center;">Categoria</td>
              <td style="width:245px;height:24px;border:1px solid #000;text-align:center;font-weight:700;font-size:12px;">${categoria}</td>
              <td style="width:55px;text-align:center;">Nome</td>
              <td style="border:1px solid #000;text-align:center;font-weight:700;font-size:13px;">${nomeCompleto}</td>
            </tr>
          </table>

          <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:9px;">
            <colgroup>
              <col style="width:62px;" />
              <col style="width:20px;" /><col style="width:20px;" /><col style="width:20px;" /><col style="width:20px;" />
              <col style="width:54px;" />
              <col style="width:15px;" /><col style="width:15px;" /><col style="width:15px;" /><col style="width:15px;" />
              <col style="width:64px;" />
              <col style="width:54px;" />
              <col style="width:32px;" />
              <col style="width:10px;" />
              <col style="width:62px;" />
              <col style="width:20px;" /><col style="width:20px;" /><col style="width:20px;" /><col style="width:20px;" />
              <col style="width:54px;" />
              <col style="width:15px;" /><col style="width:15px;" /><col style="width:15px;" /><col style="width:15px;" />
              <col style="width:64px;" />
              <col style="width:54px;" />
              <col style="width:32px;" />
            </colgroup>
            <thead>
              <tr>
                <th colspan="12" style="border:1.5px solid #000;padding:3px;font-size:10px;font-weight:700;">Serviços a trocar</th>
                <th rowspan="3" style="border:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-size:9px;font-weight:700;">Chefia</th>
                <th style="border:none;"></th>
                <th colspan="12" style="border:1.5px solid #000;padding:3px;font-size:10px;font-weight:700;">Serviços a fazer</th>
                <th rowspan="3" style="border:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-size:9px;font-weight:700;">Chefia</th>
              </tr>
              <tr>
                <th colspan="6" style="border:1.5px solid #000;padding:2px;font-size:10px;font-weight:700;">Serviço/Turno</th>
                <th colspan="6" style="border:1.5px solid #000;padding:2px;font-size:10px;font-weight:700;">Quem faz</th>
                <th style="border:none;"></th>
                <th colspan="6" style="border:1.5px solid #000;padding:2px;font-size:10px;font-weight:700;">Serviço/Turno</th>
                <th colspan="6" style="border:1.5px solid #000;padding:2px;font-size:10px;font-weight:700;">A quem pertence</th>
              </tr>
              <tr style="height:36px;">
                <th style="border-left:1.5px solid #000;border-right:1px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Data serviço</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">08-16</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">08-19</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">16-00</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">00-08</th>
                <th style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Assinatura</th>
                <th colspan="4" style="border:1px solid #000;border-bottom:1.5px solid #000;font-weight:700;">N.º escala</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Nome</th>
                <th style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Assinatura</th>
                <th style="border:none;"></th>
                <th style="border-left:1.5px solid #000;border-right:1px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Data serviço</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">08-16</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">08-19</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">16-00</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;">00-08</th>
                <th style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Assinatura</th>
                <th colspan="4" style="border:1px solid #000;border-bottom:1.5px solid #000;font-weight:700;">N.º escala</th>
                <th style="border:1px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Nome</th>
                <th style="border-left:1px solid #000;border-right:1.5px solid #000;border-bottom:1.5px solid #000;font-weight:700;">Assinatura</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>

          <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:9px;">
            <tr>
              <td style="width:49%;border:1.5px solid #000;border-bottom:1px solid #000;text-align:center;padding:2px;font-weight:700;">Parecer/decisão da Chefia da Corporação</td>
              <td style="width:2%;border:none;"></td>
              <td style="width:49%;border:1.5px solid #000;border-bottom:1px solid #000;text-align:center;padding:2px;font-weight:700;">Decisão do Dirigente (se aplicável)</td>
            </tr>
            <tr style="height:56px;">
              <td style="border-left:1.5px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
              <td style="border:none;"></td>
              <td style="border-left:1.5px solid #000;border-right:1.5px solid #000;border-bottom:1px solid #000;"></td>
            </tr>
          </table>
          <div style="font-size:9px;margin-top:4px;text-align:left;">
            Quando o serviço a trocar resulta de uma troca anterior, deve ser assinalado com a letra “T” no turno a trocar.
          </div>
        </div>
      `;
    }

    function drawSingleSwapPageOnJsPDF(doc, monthLabel, slotData) {
      const pageW = 297;
      const marginL = 10;
      const el = slotData.element || {};
      const scaleDigits = splitDigits(el.scaleNum, 4);
      const srhDigits = splitDigits(el.srh, 6);
      const nomeEscala = getElementScaleNameForSheet(el);
      const categoria = String(el.category || '').toUpperCase();
      const nomeCompleto = String(el.name || '').toUpperCase();

      doc.setTextColor(0, 0, 0);
      doc.setDrawColor(0, 0, 0);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('Registo de Trocas de Serviço', pageW / 2, 12, { align: 'center' });
      doc.setFontSize(7.5);
      doc.text('anexo circular 1-GDG-2026', pageW / 2, 16, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.text('Mês', 132, 22.5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(monthLabel, 152, 22.5, { align: 'center' });
      doc.setLineWidth(0.25);
      doc.line(135, 23.5, 170, 23.5);

      const yRow5 = 27;
      const hRow5 = 6.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('N.º escala', marginL + 9, yRow5 + 4.5, { align: 'center' });

      let curX = marginL + 20;
      for (let i = 0; i < 4; i++) {
        doc.rect(curX, yRow5, 6.5, hRow5);
        if (scaleDigits[i]) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10.5);
          doc.text(scaleDigits[i], curX + 3.25, yRow5 + 4.7, { align: 'center' });
        }
        curX += 6.5;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('Nome escala', curX + 13, yRow5 + 4.5, { align: 'center' });
      curX += 26;
      doc.rect(curX, yRow5, 42, hRow5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(nomeEscala, curX + 21, yRow5 + 4.8, { align: 'center' });
      curX += 42;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('SRH', curX + 12, yRow5 + 4.5, { align: 'center' });
      curX += 22;
      for (let i = 0; i < 6; i++) {
        doc.rect(curX, yRow5, 6.5, hRow5);
        if (srhDigits[i]) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10.5);
          doc.text(srhDigits[i], curX + 3.25, yRow5 + 4.7, { align: 'center' });
        }
        curX += 6.5;
      }

      const yRow7 = 36;
      const hRow7 = 7;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('Categoria', marginL + 9, yRow7 + 4.8, { align: 'center' });
      doc.rect(marginL + 20, yRow7, 74, hRow7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(categoria, marginL + 57, yRow7 + 5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('Nome', marginL + 104, yRow7 + 4.8, { align: 'center' });
      doc.rect(marginL + 114, yRow7, 163, hRow7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(nomeCompleto, marginL + 195.5, yRow7 + 5, { align: 'center' });

      const colWidths = [20, 6.5, 6.5, 6.5, 6.5, 17, 4.5, 4.5, 4.5, 4.5, 22, 17, 10];
      const blockW = colWidths.reduce((a, b) => a + b, 0);
      const gapW = 18;
      const leftBlockX = marginL;
      const rightBlockX = marginL + blockW + gapW;

      const drawBlockHeaders = (startX, mainTitle, subRightTitle) => {
        const yH1 = 47;
        const hH1 = 5.5;
        const yH2 = yH1 + hH1;
        const hH2 = 5.5;
        const yH3 = yH2 + hH2;
        const hH3 = 10.5;

        const wMain = blockW - colWidths[12];
        const wChefia = colWidths[12];
        const wLeftSub = colWidths.slice(0, 6).reduce((a, b) => a + b, 0);
        const wRightSub = colWidths.slice(6, 12).reduce((a, b) => a + b, 0);

        doc.setLineWidth(0.45);
        doc.rect(startX, yH1, wMain, hH1);
        doc.rect(startX + wMain, yH1, wChefia, hH1 + hH2 + hH3);
        doc.rect(startX, yH2, wLeftSub, hH2);
        doc.rect(startX + wLeftSub, yH2, wRightSub, hH2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.text(mainTitle, startX + wMain / 2, yH1 + 3.9, { align: 'center' });
        doc.text('Serviço/Turno', startX + wLeftSub / 2, yH2 + 3.9, { align: 'center' });
        doc.text(subRightTitle, startX + wLeftSub + wRightSub / 2, yH2 + 3.9, { align: 'center' });

        doc.setFontSize(8.5);
        doc.text('Chefia', startX + wMain + wChefia / 2 + 1, yH1 + (hH1 + hH2 + hH3) / 2 + 4, { angle: 90 });

        doc.setLineWidth(0.25);
        let cx = startX;
        const headersL3 = [
          { label: 'Data serviço', span: 1, rot: false },
          { label: '08-16', span: 1, rot: true },
          { label: '08-19', span: 1, rot: true },
          { label: '16-00', span: 1, rot: true },
          { label: '00-08', span: 1, rot: true },
          { label: 'Assinatura', span: 1, rot: false },
          { label: 'N.º escala', span: 4, rot: false },
          { label: 'Nome', span: 1, rot: false },
          { label: 'Assinatura', span: 1, rot: false }
        ];

        let colIdx = 0;
        headersL3.forEach((hObj) => {
          let wSpan = 0;
          for (let k = 0; k < hObj.span; k++) wSpan += colWidths[colIdx + k];
          doc.rect(cx, yH3, wSpan, hH3);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          if (hObj.rot) {
            doc.text(hObj.label, cx + wSpan / 2 + 1, yH3 + hH3 - 1.5, { angle: 90 });
          } else {
            doc.text(hObj.label, cx + wSpan / 2, yH3 + hH3 / 2 + 1, { align: 'center' });
          }
          cx += wSpan;
          colIdx += hObj.span;
        });

        doc.setLineWidth(0.45);
        doc.line(startX, yH3 + hH3, startX + blockW, yH3 + hH3);
      };

      drawBlockHeaders(leftBlockX, 'Serviços a trocar', 'Quem faz');
      drawBlockHeaders(rightBlockX, 'Serviços a fazer', 'A quem pertence');

      const dataRows = Math.max(20, slotData.trocar.length, slotData.fazer.length);
      const yDataStart = 68.5;
      const rowH = 5.3;

      const drawDataRow = (startX, yPos, entry, isLast) => {
        const digits = splitDigits(entry ? entry.partnerScaleNum : '', 4);
        let cx = startX;
        doc.setLineWidth(0.2);

        for (let c = 0; c < colWidths.length; c++) {
          const w = colWidths[c];
          doc.rect(cx, yPos, w, rowH);

          doc.setFont('helvetica', 'bold');
          if (c === 0 && entry) {
            doc.setFontSize(8);
            doc.text(entry.datePT, cx + w / 2, yPos + 3.7, { align: 'center' });
          } else if (c === 1 && entry && entry.turno === '08-16') {
            doc.setFontSize(9.5);
            doc.text('X', cx + w / 2, yPos + 3.9, { align: 'center' });
          } else if (c === 2 && entry && entry.turno === '08-19') {
            doc.setFontSize(9.5);
            doc.text('X', cx + w / 2, yPos + 3.9, { align: 'center' });
          } else if (c === 3 && entry && entry.turno === '16-00') {
            doc.setFontSize(9.5);
            doc.text('X', cx + w / 2, yPos + 3.9, { align: 'center' });
          } else if (c === 4 && entry && entry.turno === '00-08') {
            doc.setFontSize(9.5);
            doc.text('X', cx + w / 2, yPos + 3.9, { align: 'center' });
          } else if (c >= 6 && c <= 9 && digits[c - 6]) {
            doc.setFontSize(8.5);
            doc.text(digits[c - 6], cx + w / 2, yPos + 3.8, { align: 'center' });
          } else if (c === 10 && entry && entry.partnerScaleName) {
            doc.setFontSize(8);
            doc.text(entry.partnerScaleName, cx + w / 2, yPos + 3.7, { align: 'center' });
          }

          cx += w;
        }

        doc.setLineWidth(0.45);
        const wLeftSub = colWidths.slice(0, 6).reduce((a, b) => a + b, 0);
        const wMain = blockW - colWidths[12];
        doc.line(startX, yPos, startX, yPos + rowH);
        doc.line(startX + wLeftSub, yPos, startX + wLeftSub, yPos + rowH);
        doc.line(startX + wMain, yPos, startX + wMain, yPos + rowH);
        doc.line(startX + blockW, yPos, startX + blockW, yPos + rowH);
        if (isLast) {
          doc.line(startX, yPos + rowH, startX + blockW, yPos + rowH);
        }
      };

      for (let r = 0; r < dataRows; r++) {
        const yPos = yDataStart + r * rowH;
        const isLast = r === dataRows - 1;
        drawDataRow(leftBlockX, yPos, slotData.trocar[r] || null, isLast);
        drawDataRow(rightBlockX, yPos, slotData.fazer[r] || null, isLast);
      }

      let yFooter = yDataStart + dataRows * rowH + 4;
      if (yFooter + 28 > 202) {
        doc.addPage('a4', 'landscape');
        doc.setTextColor(0, 0, 0);
        doc.setDrawColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(`Registo de Trocas de Serviço — ${nomeEscala} (${monthLabel}) [Cont.]`, pageW / 2, 14, { align: 'center' });
        yFooter = 22;
      }
      const boxW = 135;
      const rightBoxX = marginL + 277 - boxW;

      doc.setLineWidth(0.45);
      doc.rect(marginL, yFooter, boxW, 5.5);
      doc.rect(rightBoxX, yFooter, boxW, 5.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('Parecer/decisão da Chefia da Corporação', marginL + boxW / 2, yFooter + 3.8, { align: 'center' });
      doc.text('Decisão do Dirigente (se aplicável)', rightBoxX + boxW / 2, yFooter + 3.8, { align: 'center' });

      doc.rect(marginL, yFooter + 5.5, boxW, 18);
      doc.rect(rightBoxX, yFooter + 5.5, boxW, 18);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text('Quando o serviço a trocar resulta de uma troca anterior, deve ser assinalado com a letra “T” no turno a trocar.', marginL, yFooter + 27.5);
    }

    function generateJsPDFForSwap(rule, singleSlotIdx = null) {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('Biblioteca PDF a carregar. Tente novamente dentro de instantes.');
        return null;
      }
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const { monthLabel, slots } = buildSwapSheetDataForRule(rule);

      if (singleSlotIdx !== null && slots[singleSlotIdx]) {
        drawSingleSwapPageOnJsPDF(doc, monthLabel, slots[singleSlotIdx]);
        const s = slots[singleSlotIdx];
        const elName = getElementScaleNameForSheet(s.element) || s.slotTitle;
        const safeName = elName.replace(/[^a-zA-Z0-9_-]/g, '_');
        return {
          doc,
          fileName: `Trocas_${s.slotTitle.replace(/\s+/g, '_')}_${safeName}_${rule.startDate}.pdf`
        };
      } else {
        slots.forEach((s, idx) => {
          if (idx > 0) doc.addPage('a4', 'landscape');
          drawSingleSwapPageOnJsPDF(doc, monthLabel, s);
        });
        return {
          doc,
          fileName: `Trocas_Todos_Elementos_${rule.startDate}_a_${rule.endDate}.pdf`
        };
      }
    }

    function openSwapPdfModal(ruleId) {
      const rule = appState.swapRules.find((r) => Number(r.id) === Number(ruleId));
      if (!rule) return;

      currentPdfSwapRuleId = Number(rule.id);
      currentPdfElementSlotIdx = 0;

      const tipoLabel = rule.category === 'certas'
        ? (rule.subType === '1_2' ? 'Troca Certa 1/2' : `Troca Certa 2/4 (${rule.elevador || '16-00'})`)
        : 'Troca Normal';

      document.getElementById('swapPdfModalTitle').textContent = `Folhas de Trocas — ${tipoLabel}`;
      document.getElementById('swapPdfModalSubtitle').textContent = `Período: ${formatDatePT(rule.startDate)} a ${formatDatePT(rule.endDate)} • Anexo Circular 1-GDG-2026`;

      renderSwapPdfModalContent();
      document.getElementById('swapPdfModal').classList.remove('hidden');
    }

    function renderSwapPdfModalContent() {
      const rule = appState.swapRules.find((r) => Number(r.id) === Number(currentPdfSwapRuleId));
      if (!rule) return;

      const { monthLabel, slots } = buildSwapSheetDataForRule(rule);
      if (currentPdfElementSlotIdx >= slots.length) currentPdfElementSlotIdx = 0;

      const tabsWrap = document.getElementById('swapPdfElementTabs');
      tabsWrap.innerHTML = slots.map((s, idx) => {
        const isActive = idx === currentPdfElementSlotIdx;
        const elLabel = s.element
          ? `${s.element.scaleNum ? `[${s.element.scaleNum}] ` : ''}${getElementScaleNameForSheet(s.element)}`
          : 'Não definido';
        return `
          <button type="button" data-slot-idx="${idx}"
            class="btn-pdf-slot-tab p-2.5 rounded-xl border text-left transition ${isActive
              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
              : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'}">
            <div class="font-extrabold text-xs">${s.slotTitle}</div>
            <div class="text-[11px] truncate opacity-90">${elLabel}</div>
          </button>
        `;
      }).join('');

      tabsWrap.querySelectorAll('.btn-pdf-slot-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentPdfElementSlotIdx = Number(btn.dataset.slotIdx);
          renderSwapPdfModalContent();
        });
      });

      const activeSlot = slots[currentPdfElementSlotIdx];
      document.getElementById('swapPdfSheetPreview').innerHTML = renderSwapSheetHTMLPreview(monthLabel, activeSlot);
    }

    function downloadCurrentSwapPdf(allElements = false) {
      const rule = appState.swapRules.find((r) => Number(r.id) === Number(currentPdfSwapRuleId));
      if (!rule) return;
      const result = generateJsPDFForSwap(rule, allElements ? null : currentPdfElementSlotIdx);
      if (!result) return;
      result.doc.save(result.fileName);
      showToast(`PDF transferido: ${result.fileName}`);
    }

    async function shareCurrentSwapPdf() {
      const rule = appState.swapRules.find((r) => Number(r.id) === Number(currentPdfSwapRuleId));
      if (!rule) return;
      const result = generateJsPDFForSwap(rule, currentPdfElementSlotIdx);
      if (!result) return;

      const pdfBlob = result.doc.output('blob');
      const pdfFile = new File([pdfBlob], result.fileName, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        try {
          await navigator.share({
            title: 'Registo de Trocas de Serviço',
            text: `Folha de Trocas de Serviço (${result.fileName})`,
            files: [pdfFile]
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }

      result.doc.save(result.fileName);
      showToast('PDF transferido! Utilize o menu de partilha do dispositivo (Gmail, WhatsApp, Files) para enviar o ficheiro guardado.');
    }

    function closeSwapPdfModal() {
      document.getElementById('swapPdfModal').classList.add('hidden');
    }
