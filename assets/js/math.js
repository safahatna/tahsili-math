(function () {
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function toAr(n) {
    return String(n).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderLatex(tex, displayMode) {
    try {
      if (window.katex && typeof window.katex.renderToString === 'function') {
        const html = window.katex.renderToString(tex.trim(), {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false,
          trust: false,
        });
        return displayMode
          ? '<div class="math-block">' + html + '</div>'
          : '<span class="math-inline">' + html + '</span>';
      }
    } catch (_) {}
    return '<span class="math-inline" dir="ltr">' + escapeHtml(tex) + '</span>';
  }

  /**
   * Renders mixed Arabic text and LaTeX delimiters:
   * $$...$$, \[...\], $...$, \(...\)
   */
  function renderMathText(raw) {
    if (raw == null) return '';
    const text = String(raw);
    // Tokenize display math and inline math safely
    const pattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?!\$)(?:\\.|[^$\\\n])+?\$|\\\([\s\S]+?\\\))/g;
    let out = '';
    let lastIdx = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIdx) {
        out += escapeHtml(text.slice(lastIdx, match.index)).replace(/\n/g, '<br/>');
      }
      const token = match[0];
      if (token.startsWith('$$') && token.endsWith('$$')) {
        out += renderLatex(token.slice(2, -2), true);
      } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
        out += renderLatex(token.slice(2, -2), true);
      } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
        out += renderLatex(token.slice(2, -2), false);
      } else if (token.startsWith('$') && token.endsWith('$')) {
        out += renderLatex(token.slice(1, -1), false);
      } else {
        out += escapeHtml(token);
      }
      lastIdx = pattern.lastIndex;
    }
    if (lastIdx < text.length) {
      out += escapeHtml(text.slice(lastIdx)).replace(/\n/g, '<br/>');
    }
    return out;
  }

  function formatDuration(totalSec) {
    const s = Math.max(0, Math.floor(totalSec || 0));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return toAr(mm + ':' + ss);
  }

  function formatArabicDate(isoStr) {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      const now = new Date();
      const diffMs = now - d;
      const diffDays = Math.floor(diffMs / 86400000);
      const timeStr = d.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
      if (diffDays === 0 && now.getDate() === d.getDate()) return 'اليوم · ' + timeStr;
      if (diffDays === 1) return 'أمس · ' + timeStr;
      return d.toLocaleDateString('ar-SA', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (_) {
      return isoStr;
    }
  }

  function formatBytes(bytes) {
    if (!bytes) return '';
    const mb = bytes / (1024 * 1024);
    return toAr(mb.toFixed(1)) + ' م.ب';
  }

  window.MATH_UTIL = {
    toAr,
    escapeHtml,
    renderLatex,
    renderMathText,
    formatDuration,
    formatArabicDate,
    formatBytes,
  };
})();
