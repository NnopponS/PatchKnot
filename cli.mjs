#!/usr/bin/env node
import { main } from './src/cli.mjs'
import { printable } from './src/display.mjs'
try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  console.error('PatchKnot · ' + printable(error.message))
  process.exitCode = 2
}
