/**
 * МатБақылау — Демо деректер (тек жергілікті режимде бірінші ашқанда)
 */
(function () {
  function makeDemoScreenshotCanvas(title, urlText, bodyLines, accentColor, timeLabel) {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 540;
    const ctx = c.getContext('2d');

    // Window background
    ctx.fillStyle = '#f3f4f6';
    ctx.fillRect(0, 0, 960, 540);

    // Browser chrome
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, 960, 68);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 10, 260, 30);
    ctx.fillStyle = accentColor;
    ctx.fillRect(14, 10, 260, 4);
    ctx.fillStyle = '#1f2937';
    ctx.font = '600 13px Manrope, sans-serif';
    ctx.fillText(title, 26, 30);

    // Inactive tab hint
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(280, 14, 210, 26);
    ctx.fillStyle = '#4b5563';
    ctx.font = '500 12px Manrope, sans-serif';
    ctx.fillText('МатБақылау — БЖБ №3', 292, 31);

    // Address bar
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(16, 44, 928, 20);
    ctx.fillStyle = '#6b7280';
    ctx.font = '500 12px monospace';
    ctx.fillText(urlText, 28, 58);

    // Main content card
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(48, 96, 864, 386);
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 96, 864, 386);

    ctx.fillStyle = accentColor;
    ctx.fillRect(48, 96, 864, 6);

    ctx.fillStyle = '#111827';
    ctx.font = '700 22px Manrope, sans-serif';
    ctx.fillText(bodyLines[0], 84, 146);

    ctx.fillStyle = '#374151';
    ctx.font = '500 18px Manrope, sans-serif';
    bodyLines.slice(1).forEach((line, idx) => {
      ctx.fillText(line, 84, 198 + idx * 42);
    });

    // Subtle demo badge bottom-right
    ctx.fillStyle = 'rgba(23, 33, 30, 0.85)';
    ctx.fillRect(676, 494, 264, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 13px monospace';
    ctx.fillText('DEMO СКРИНШОТ • ' + timeLabel, 694, 515);

    return c.toDataURL('image/jpeg', 0.72);
  }

  window.MATBAK_SEED = {
    createDemoData() {
      const now = Date.now();
      const exam1Id = 'demo-exam-alg-8';
      const exam2Id = 'demo-exam-geom-9';

      const exams = [
        {
          id: exam1Id,
          code: 'ALG-8B',
          title: 'Квадрат теңдеулер (БЖБ №3)',
          type: 'БЖБ',
          grade: '8-сынып',
          durationMin: 40,
          active: true,
          instructions: 'Әр тапсырманың толық шығару жолын дәптерге көк қаламмен ұқыпты жазыңыз. Калькулятор және басқа сайттарды қолдануға тыйым салынады.',
          proctoring: {
            requireScreenShare: true,
            screenshotIntervalSec: 30,
            captureOnExit: true,
            requireFullscreen: true,
            blockCopy: true,
            watermark: true,
          },
          tasks: [
            {
              id: 't1',
              type: 'text',
              points: 4,
              text: 'Квадрат теңдеуді дискриминант формуласы арқылы шешіңіз:\n$$2x^2 - 7x + 3 = 0$$\nТабылған түбірлерді $x_1$ және $x_2$ ретінде жазып, тексеру орындаңыз.',
            },
            {
              id: 't2',
              type: 'text',
              points: 4,
              text: 'Виет теоремасын қолданып, $x^2 - 9x + 14 = 0$ теңдеуінің түбірлерін таппай-ақ мына өрнектердің мәнін есептеңіз:\nа) $x_1 + x_2$\nә) $x_1 \\cdot x_2$\nб) $\\frac{1}{x_1} + \\frac{1}{x_2}$',
            },
            {
              id: 't3',
              type: 'text',
              points: 5,
              text: 'Биквадрат теңдеуді жаңа айнымалы енгізу әдісімен шешіңіз:\n$$x^4 - 13x^2 + 36 = 0$$',
            },
            {
              id: 't4',
              type: 'text',
              points: 5,
              text: 'Тік төртбұрыштың периметрі $28\\text{ см}$, ал ауданы $48\\text{ см}^2$. Квадрат теңдеу құрып, тік төртбұрыштың қабырғаларын табыңыз.',
            },
          ],
          createdAt: now - 86400000 * 2,
          isDemo: true,
        },
        {
          id: exam2Id,
          code: 'GEOM-9A',
          title: 'Векторлар және координаталар (ТЖБ)',
          type: 'ТЖБ',
          grade: '9-сынып',
          durationMin: 45,
          active: true,
          instructions: 'Сызбаларды қарындашпен, сызғышпен салыңыз. Барлық есептеулерді қағазға толық жазыңыз.',
          proctoring: {
            requireScreenShare: false,
            screenshotIntervalSec: 60,
            captureOnExit: false,
            requireFullscreen: true,
            blockCopy: true,
            watermark: true,
          },
          tasks: [
            {
              id: 'g1',
              type: 'text',
              points: 5,
              text: 'Координаталары $A(-2; 3)$ және $B(4; -5)$ болатын нүктелер берілген.\nа) $\\vec{AB}$ векторының координаталарын табыңыз.\nә) $|\\vec{AB}|$ векторының ұзындығын есептеңіз.',
            },
            {
              id: 'g2',
              type: 'text',
              points: 6,
              text: '$\\vec{a} = (3; -1)$ және $\\vec{b} = (2; 6)$ векторларының скаляр көбейтіндісін табыңыз. Векторлар перпендикуляр ма? Жауабыңызды негіздеңіз.',
            },
          ],
          createdAt: now - 86400000,
          isDemo: true,
        },
      ];

      const s1Start = now - 3600000;
      const s2Start = now - 3300000;

      const s1Shot = makeDemoScreenshotCanvas(
        'МатБақылау — БЖБ №3',
        'matbakylau.github.io/exam',
        [
          '1-тапсырма. Квадрат теңдеуді шешіңіз',
          '2x² − 7x + 3 = 0',
          'Оқушы тек тапсырма берілген бетте отыр.',
          'Басқа вкладка ашылмаған.',
        ],
        '#145a4a',
        '10:15:00'
      );

      const s2Shot1 = makeDemoScreenshotCanvas(
        'Іздеу: 2x^2 - 7x + 3 = 0 шешімі',
        'search.example/solver?q=2x^2-7x+3=0',
        [
          'Мысал шешім (демо скриншот):',
          'D = b² − 4ac = (−7)² − 4·2·3 = 49 − 24 = 25',
          'x₁ = (7 + 5) / 4 = 3',
          'x₂ = (7 − 5) / 4 = 0.5',
        ],
        '#b42318',
        '10:22:18'
      );

      const s2Shot2 = makeDemoScreenshotCanvas(
        'Биквадрат теңдеу шығару жолы',
        'notes.example/biquadratic-equation',
        [
          'Мысал (демо скриншот): x⁴ − 13x² + 36 = 0',
          't = x² алмастыруын жасаймыз:',
          't² − 13t + 36 = 0  ⇒  t₁ = 4,  t₂ = 9',
          'Жауабы: x = ±2, ±3',
        ],
        '#b42318',
        '10:31:45'
      );

      const sessions = [
        {
          id: 'demo-sess-1',
          examId: exam1Id,
          examCode: 'ALG-8B',
          examTitle: 'Квадрат теңдеулер (БЖБ №3)',
          studentName: 'Серікбаева Әйгерім',
          studentClass: '8Б',
          status: 'finished',
          startedAt: s1Start,
          finishedAt: s1Start + 31 * 60 * 1000,
          durationSec: 31 * 60,
          tabExitCount: 0,
          totalAwaySec: 0,
          maxAwaySec: 0,
          copyAttempts: 0,
          fullscreenExits: 0,
          screenShareStops: 0,
          screenShareEnabled: true,
          screenshotCount: 1,
          deviceInfo: 'Windows • Chrome (Desktop)',
          events: [
            { ts: s1Start, type: 'exam_start', severity: 'info', label: 'Жұмысты бастады', detail: 'Толық экран және экран бөлісу қосылды.' },
            { ts: s1Start + 15 * 60 * 1000, type: 'screenshot', severity: 'info', label: 'Автоматты скриншот', detail: 'Басқа вкладка байқалмады.' },
            { ts: s1Start + 31 * 60 * 1000, type: 'exam_finish', severity: 'ok', label: 'Жұмысты аяқтады', detail: 'Тәртіп бұзушылық тіркелген жоқ.' },
          ],
          isDemo: true,
        },
        {
          id: 'demo-sess-2',
          examId: exam1Id,
          examCode: 'ALG-8B',
          examTitle: 'Квадрат теңдеулер (БЖБ №3)',
          studentName: 'Нұрланов Ержан',
          studentClass: '8Б',
          status: 'finished',
          startedAt: s2Start,
          finishedAt: s2Start + 36 * 60 * 1000,
          durationSec: 36 * 60,
          tabExitCount: 3,
          totalAwaySec: 112,
          maxAwaySec: 54,
          copyAttempts: 1,
          fullscreenExits: 2,
          screenShareStops: 0,
          screenShareEnabled: true,
          screenshotCount: 2,
          deviceInfo: 'Windows • Edge (Desktop)',
          events: [
            { ts: s2Start, type: 'exam_start', severity: 'info', label: 'Жұмысты бастады', detail: 'Экран бөлісу белсенді.' },
            { ts: s2Start + 8 * 60 * 1000, type: 'tab_exit', severity: 'warn', label: 'Басқа вкладкаға шықты (#1)', detail: '34 сек сыртта болды' },
            { ts: s2Start + 8 * 60 * 1000 + 34000, type: 'tab_return', severity: 'warn', label: 'Қайта оралды', detail: 'Жалпы уақыт: 34 сек (скриншот түсірілді)' },
            { ts: s2Start + 14 * 60 * 1000, type: 'copy_attempt', severity: 'warn', label: 'Көшіру әрекеті (Ctrl+C)', detail: 'Әрекет бұғатталды' },
            { ts: s2Start + 17 * 60 * 1000, type: 'tab_exit', severity: 'danger', label: 'Басқа вкладкаға шықты (#2)', detail: '54 сек сыртта болды' },
            { ts: s2Start + 17 * 60 * 1000 + 54000, type: 'fullscreen_exit', severity: 'warn', label: 'Толық экраннан шықты', detail: 'Қайта қалпына келтірілді' },
            { ts: s2Start + 25 * 60 * 1000, type: 'tab_exit', severity: 'danger', label: 'Басқа вкладкаға шықты (#3)', detail: '24 сек сыртта болды' },
            { ts: s2Start + 36 * 60 * 1000, type: 'exam_finish', severity: 'ok', label: 'Жұмысты аяқтады', detail: '3 рет вкладка ауыстырған (1 мин 52 сек).' },
          ],
          isDemo: true,
        },
      ];

      const screenshots = [
        {
          id: 'demo-shot-1',
          sessionId: 'demo-sess-1',
          ts: s1Start + 15 * 60 * 1000,
          trigger: 'auto',
          suspicious: false,
          dataUrl: s1Shot,
          isDemo: true,
        },
        {
          id: 'demo-shot-2',
          sessionId: 'demo-sess-2',
          ts: s2Start + 8 * 60 * 1000 + 18000,
          trigger: 'exit',
          suspicious: true,
          dataUrl: s2Shot1,
          isDemo: true,
        },
        {
          id: 'demo-shot-3',
          sessionId: 'demo-sess-2',
          ts: s2Start + 17 * 60 * 1000 + 25000,
          trigger: 'exit',
          suspicious: true,
          dataUrl: s2Shot2,
          isDemo: true,
        },
      ];

      return { exams, sessions, screenshots };
    },
  };
})();
