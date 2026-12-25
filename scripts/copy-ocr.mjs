// Self-hosts the OCR engine and language data, so no screenshot or request goes to a third party.
import { copyFileSync, mkdirSync } from 'node:fs'

const out = 'public/ocr'
mkdirSync(out, { recursive: true })
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', `${out}/worker.min.js`)
for (const variant of ['', '-simd', '-relaxedsimd']) {
  const file = `tesseract-core${variant}-lstm.wasm.js`
  copyFileSync(`node_modules/tesseract.js-core/${file}`, `${out}/${file}`)
}
for (const lang of ['heb', 'eng']) {
  const file = `${lang}.traineddata.gz`
  copyFileSync(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${file}`, `${out}/${file}`)
}
