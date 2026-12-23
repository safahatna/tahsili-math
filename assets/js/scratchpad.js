(function () {
  class Scratchpad {
    constructor(rootEl) {
      this.root = rootEl;
      this.isOpen = false;
      this.isExpanded = false;
      this.tool = 'pen';       // 'pen' | 'eraser'
      this.inkIndex = 1;       // 1 | 2 | 3 (maps to CSS vars --scratch-ink-1..3)
      this.strokeWidth = 2.4;
      this.showGrid = true;
      this.strokes = [];       // [{ tool, inkIndex, width, points:[{x,y,p}] }]
      this.currentStroke = null;
      this.activePointerId = null;
      this.canvas = null;
      this.ctx = null;
      this.resizeObserver = null;
    }

    getInkColor(idx) {
      const style = getComputedStyle(document.documentElement);
      const val = style.getPropertyValue('--scratch-ink-' + idx).trim();
      return val || '#1C1B19';
    }

    toggle() {
      if (!this.isOpen) this.tool = 'pen';
      this.isOpen = !this.isOpen;
      this.render();
    }

    open() {
      if (!this.isOpen) {
        this.tool = 'pen';
        this.isOpen = true;
        this.render();
      }
    }

    close() {
      if (this.isOpen) {
        this.isOpen = false;
        this.isExpanded = false;
        this.render();
      }
    }

    undo() {
      if (this.strokes.length > 0) {
        this.strokes.pop();
        this.redraw();
      }
    }

    clear() {
      this.strokes = [];
      this.redraw();
    }

    onThemeChange() {
      if (this.isOpen) this.redraw();
    }

    render() {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
      if (!this.isOpen) {
        this.root.innerHTML = '';
        this.canvas = null;
        this.ctx = null;
        return;
      }

      const ic = window.ICONS;
      this.root.innerHTML = `
        <div class="scratch-panel ${this.isExpanded ? 'expanded' : ''}" role="dialog" aria-label="سبورة الحل">
          <div class="scratch-header">
            <div class="scratch-tools">
              <button type="button" class="scratch-tool-btn ${this.tool === 'pen' ? 'active' : ''}" data-sp-tool="pen" title="قلم">
                ${ic.pen(14)}<span>قلم</span>
              </button>
              <button type="button" class="scratch-tool-btn ${this.tool === 'eraser' ? 'active' : ''}" data-sp-tool="eraser" title="ممحاة">
                ${ic.eraser(14)}<span>ممحاة</span>
              </button>
              <span style="width:1px;height:18px;background:var(--border-subtle);margin:0 2px;"></span>
              <button type="button" class="ink-dot ${this.inkIndex === 1 ? 'active' : ''}" data-sp-ink="1" style="background:var(--scratch-ink-1);" aria-label="حبر أساسي"></button>
              <button type="button" class="ink-dot ${this.inkIndex === 2 ? 'active' : ''}" data-sp-ink="2" style="background:var(--scratch-ink-2);" aria-label="حبر أخضر/ذهبي"></button>
              <button type="button" class="ink-dot ${this.inkIndex === 3 ? 'active' : ''}" data-sp-ink="3" style="background:var(--scratch-ink-3);" aria-label="حبر أحمر"></button>
              <span style="width:1px;height:18px;background:var(--border-subtle);margin:0 2px;"></span>
              <button type="button" class="scratch-tool-btn" data-sp-action="undo" title="تراجع">${ic.undo(14)}<span>تراجع</span></button>
              <button type="button" class="scratch-tool-btn" data-sp-action="clear" title="مسح الكل">${ic.trash(14)}<span>مسح</span></button>
              <button type="button" class="scratch-tool-btn ${this.showGrid ? 'active' : ''}" data-sp-action="grid" title="الشبكة">${ic.grid(13)}</button>
            </div>
            <div class="scratch-tools">
              <button type="button" class="scratch-tool-btn" data-sp-action="expand" title="${this.isExpanded ? 'تصغير' : 'توسيع'}">
                ${this.isExpanded ? ic.minimize(14) : ic.maximize(14)}
              </button>
              <button type="button" class="scratch-tool-btn" data-sp-action="close" title="إغلاق">${ic.close(14)}</button>
            </div>
          </div>
          <div class="scratch-canvas-wrap ${this.showGrid ? 'with-grid' : ''}">
            <canvas class="scratch-canvas" id="scratchpad-canvas"></canvas>
          </div>
          <div class="scratch-footer-hint">
            <span>يدعم Apple Pencil Pro واللمس والماوس</span>
            <span id="scratch-stroke-count"></span>
          </div>
        </div>
      `;

      this.canvas = this.root.querySelector('#scratchpad-canvas');
      this.ctx = this.canvas.getContext('2d');
      this.bindToolbar();
      this.bindCanvasEvents();
      this.setupCanvasSize();

      const wrap = this.root.querySelector('.scratch-canvas-wrap');
      if (window.ResizeObserver && wrap) {
        this.resizeObserver = new ResizeObserver(() => this.setupCanvasSize());
        this.resizeObserver.observe(wrap);
      }
    }

    bindToolbar() {
      this.root.querySelectorAll('[data-sp-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.tool = btn.getAttribute('data-sp-tool');
          this.render();
        });
      });
      this.root.querySelectorAll('[data-sp-ink]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.inkIndex = Number(btn.getAttribute('data-sp-ink'));
          this.tool = 'pen';
          this.render();
        });
      });
      this.root.querySelectorAll('[data-sp-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-sp-action');
          if (act === 'undo') this.undo();
          else if (act === 'clear') this.clear();
          else if (act === 'grid') { this.showGrid = !this.showGrid; this.render(); }
          else if (act === 'expand') { this.isExpanded = !this.isExpanded; this.render(); }
          else if (act === 'close') this.close();
        });
      });
    }

    setupCanvasSize() {
      if (!this.canvas) return;
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(10, Math.floor(rect.width));
      const h = Math.max(10, Math.floor(rect.height));
      if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
        this.canvas.width = w * dpr;
        this.canvas.height = h * dpr;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      this.redraw();
    }

    getPoint(e) {
      const rect = this.canvas.getBoundingClientRect();
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      return {
        x: (e.clientX - rect.left) / Math.max(1, rect.width),
        y: (e.clientY - rect.top) / Math.max(1, rect.height),
        p: pressure,
      };
    }

    bindCanvasEvents() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (e) => {
        if (this.activePointerId !== null) return;
        e.preventDefault();
        this.activePointerId = e.pointerId;
        try { c.setPointerCapture(e.pointerId); } catch (_) {}
        const pt = this.getPoint(e);
        this.currentStroke = {
          tool: this.tool,
          inkIndex: this.inkIndex,
          width: this.tool === 'eraser' ? 18 : this.strokeWidth,
          points: [pt],
        };
        this.strokes.push(this.currentStroke);
        this.drawSegment(this.currentStroke, pt, pt);
      });

      c.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.activePointerId || !this.currentStroke) return;
        e.preventDefault();
        const pt = this.getPoint(e);
        const pts = this.currentStroke.points;
        const prev = pts[pts.length - 1];
        pts.push(pt);
        this.drawSegment(this.currentStroke, prev, pt);
      });

      const endStroke = (e) => {
        if (e.pointerId !== this.activePointerId) return;
        this.activePointerId = null;
        this.currentStroke = null;
        this.updateStrokeCount();
      };
      c.addEventListener('pointerup', endStroke);
      c.addEventListener('pointercancel', endStroke);
    }

    drawSegment(stroke, p1, p2) {
      if (!this.ctx || !this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const ctx = this.ctx;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (stroke.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = stroke.width;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = this.getInkColor(stroke.inkIndex);
        const pressureScale = 0.65 + (p2.p || 0.5) * 0.9;
        ctx.lineWidth = stroke.width * pressureScale;
      }
      ctx.beginPath();
      ctx.moveTo(p1.x * rect.width, p1.y * rect.height);
      ctx.lineTo(p2.x * rect.width, p2.y * rect.height);
      ctx.stroke();
      ctx.restore();
    }

    redraw() {
      if (!this.ctx || !this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      this.ctx.clearRect(0, 0, rect.width, rect.height);
      for (const stroke of this.strokes) {
        const pts = stroke.points;
        if (!pts.length) continue;
        if (pts.length === 1) {
          this.drawSegment(stroke, pts[0], pts[0]);
        } else {
          for (let i = 1; i < pts.length; i++) {
            this.drawSegment(stroke, pts[i - 1], pts[i]);
          }
        }
      }
      this.updateStrokeCount();
    }

    updateStrokeCount() {
      const el = this.root.querySelector('#scratch-stroke-count');
      if (el) {
        el.textContent = this.strokes.length
          ? window.MATH_UTIL.toAr(this.strokes.length) + ' خطوة'
          : 'جاهز للكتابة';
      }
    }
  }

  window.Scratchpad = Scratchpad;
})();
