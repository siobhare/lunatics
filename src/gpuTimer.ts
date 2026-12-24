interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Измеряет, сколько видеокарта тратит на кадр. Работает не во всех браузерах */
export class GpuTimer {
  private readonly ext: TimerExt | null;
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  total = 0;
  count = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
  }

  /** Среднее время кадра в мс, null - браузер не сообщает */
  get ms(): number | null {
    return this.count > 5 ? this.total / this.count : null;
  }

  begin(): void {
    if (!this.ext || this.pending.length > 6) return;
    this.active = this.gl.createQuery();
    if (this.active) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.active);
  }

  end(): void {
    if (!this.ext) return;
    if (this.active) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.pending.push(this.active);
      this.active = null;
    }
    while (this.pending.length > 0) {
      const q = this.pending[0];
      if (!this.gl.getQueryParameter(q, this.gl.QUERY_RESULT_AVAILABLE)) break;
      if (!this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
        this.total += this.gl.getQueryParameter(q, this.gl.QUERY_RESULT) / 1e6;
        this.count++;
      }
      this.gl.deleteQuery(q);
      this.pending.shift();
    }
  }
}
