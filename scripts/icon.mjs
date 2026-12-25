// Draws the iPhone home screen icon from icon.svg. iPhones don't take an SVG, and round the corners themselves.
import { readFileSync } from 'node:fs'
import sharp from 'sharp'

const SIZE = 180
const svg = readFileSync('public/icon.svg', 'utf8')
const square = svg.replace(/(<rect width="64" height="64") rx="\d+"/, '$1')
if (square === svg) throw new Error('icon.svg no longer starts with a rounded 64 by 64 background, so its corners would be black on an iPhone.')

await sharp(Buffer.from(square), { density: (72 * SIZE) / 64 })
  .resize(SIZE, SIZE)
  .removeAlpha()
  .png()
  .toFile('public/apple-touch-icon.png')
