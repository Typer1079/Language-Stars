// Microphone capture for on-device listening (src/lib/moonshine.ts): mono audio in ~100 ms pieces.
class LsMicCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.size = Math.round(sampleRate / 10)
    this.buf = new Float32Array(this.size)
    this.n = 0
  }

  process(inputs) {
    const input = inputs[0]
    if (input && input.length && input[0]) {
      const ch = input.length
      const len = input[0].length
      for (let i = 0; i < len; i++) {
        let v = 0
        for (let c = 0; c < ch; c++) v += input[c][i]
        this.buf[this.n++] = v / ch
        if (this.n === this.size) {
          this.port.postMessage(this.buf)
          this.buf = new Float32Array(this.size)
          this.n = 0
        }
      }
    }
    return true
  }
}
registerProcessor('ls-mic-capture', LsMicCapture)
