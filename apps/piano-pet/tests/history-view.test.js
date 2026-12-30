import { describe, it, expect } from 'vitest';
import { historyCardMarkup, songCollectionMarkup, calendarCellsMarkup, weeklyChartSvg, formatDateJa } from '../js/history-view.js';

// 「きろく」画面の組み立て（#382 で app.js から遅延モジュールへ移した）。
describe('historyCardMarkup', () => {
  const session = { date: '2026-09-02', totalCount: 3, songs: [{ name: '<img src=x onerror=alert(1)>', count: 3 }], praise: 'jouzu', tempo: null };

  it('曲名をエスケープし、操作の対象となる日付を載せる', () => {
    const html = historyCardMarkup(session);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('data-date="2026-09-02"');
    expect(html.match(/data-action=/g)).toHaveLength(2 + 3 + 3);   // なおす・けす＋はなまる3＋テンポ3
    expect(html).toContain('<details class="history-card__more">');   // 操作はたたんで、ひらいたときだけ（#454）
    expect(html).toContain(formatDateJa('2026-09-02'));
  });

  it('付いているスタンプだけ選択中になる', () => {
    const html = historyCardMarkup(session);
    expect(html).toMatch(/praise-stamp praise-stamp--on"[^>]*data-id="jouzu"/);
    expect(html).not.toContain('tempo-stamp--on');
  });
});

describe('historyCardMarkup のたたみ（#454）', () => {
  const base = { date: '2026-09-02', totalCount: 3, songs: [{ name: 'A', count: 3 }] };

  it('付いた印だけをたたんだ要約に出し、無ければ要約行ごと出さない', () => {
    expect(historyCardMarkup(base)).not.toContain('history-card__marks');
    const html = historyCardMarkup({ ...base, praise: 'hanamaru', tempo: 'fast' });
    const summary = html.match(/<div class="history-card__marks">(.*?)<\/div>/)[1];
    expect(summary.match(/aria-label=/g)).toHaveLength(2);
    expect(html.indexOf('history-card__marks')).toBeLessThan(html.indexOf('<details'));
  });
});

describe('songCollectionMarkup', () => {
  it('渡された色マップを使い、50かい以上に👑を付ける', () => {
    const colors = new Map([['A', { fill: '#123456' }]]);
    const html = songCollectionMarkup([{ name: 'A', count: 50 }, { name: 'B', count: 1 }], colors);
    expect(html).toContain('background:#123456');
    expect(html.match(/song-collection__crown/g)).toHaveLength(1);
  });
});

describe('calendarCellsMarkup / weeklyChartSvg', () => {
  it('空きセルはパディング、今日と未来日にクラスが付く', () => {
    const html = calendarCellsMarkup([[null, { date: '2026-09-01', day: 1, count: 10, level: 3, isToday: true, isFuture: false }, { date: '2026-09-02', day: 2, count: 0, level: 0, isToday: false, isFuture: true }]], 9);
    expect(html).toContain('cal-cell--pad');
    expect(html).toContain('class="cal-cell cal-cell--today" data-level="3" data-date="2026-09-01" title="9/1：10かい"');
    // 今日以前は押せる（#401・記録の無い日は記録画面へ #461）、先の日は押せない
    expect(html).toContain('<button type="button" class="cal-cell cal-cell--today"');
    expect(html).toContain('<span class="cal-cell cal-cell--future"');
    expect(html).toContain('cal-cell--future');
  });

  it('記録の無い今日以前の日もボタンで、読み上げ名で記録できると分かる（#461）', () => {
    const html = calendarCellsMarkup([[{ date: '2026-09-01', day: 1, count: 0, level: 0 }]], 9);
    expect(html).toContain('data-date="2026-09-01"');
    expect(html).toContain('aria-label="9/1：0かい・きろくする"');
  });

  it('棒が1本も無いときは空のグラフでなく案内を出す（#432）', () => {
    expect(weeklyChartSvg([{ total: 0, ratio: 0, label: '9/1' }])).toContain('グラフが でるよ');
  });

  it('0回の週は値ラベルを出さない', () => {
    const svg = weeklyChartSvg([{ total: 0, ratio: 0, label: '9/1' }, { total: 5, ratio: 1, label: '9/8' }]);
    expect(svg.match(/class="bar-value"/g)).toHaveLength(1);
  });
});
